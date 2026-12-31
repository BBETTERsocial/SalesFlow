import { requireProfile } from "@/lib/auth";
import { formatIst, statusLabel } from "@/lib/format";
import type { AdminLeadRow } from "@/lib/types";

const EXPORT_PAGE_SIZE = 500;

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function callbackDetails(row: AdminLeadRow) {
  if (!row.callback_at && (!row.callback_status || row.callback_status === "NONE")) return "";
  return `${row.callback_status}${row.callback_at ? ` · ${formatIst(row.callback_at)}` : ""}`;
}

function csvRow(row: AdminLeadRow) {
  return [
    row.lead_id,
    row.name || "Customer",
    row.phone,
    row.product || "",
    statusLabel(row.status),
    row.reason || "",
    row.assigned_to || "",
    row.assigned_to ? formatIst(row.assigned_start_at) : "",
    row.assigned_to ? (row.assigned_in_progress ? "In Progress" : formatIst(row.assigned_end_at)) : "",
    callbackDetails(row),
  ].map(csvCell).join(",");
}

export async function GET(request: Request) {
  const { supabase, profile } = await requireProfile();
  if (profile.role !== "admin") {
    return Response.json({ error: "Admin access only" }, { status: 403 });
  }

  const params = new URL(request.url).searchParams;
  const assigned = params.get("assigned") === "true";
  const query = params.get("query");
  const agentId = params.get("agent");
  const status = params.get("status");
  const product = params.get("product");
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  const from = params.get("from") || params.get("date");
  const to = params.get("to") || params.get("date") || from;
  if (!from || !to || !datePattern.test(from) || !datePattern.test(to)) {
    return Response.json({ error: "Choose an export date." }, { status: 400 });
  }
  if (from > to) {
    return Response.json({ error: "From date must be on or before To date." }, { status: 400 });
  }
  const rangeLabel = from === to ? from : `${from}-to-${to}`;
  const filename = `salesflow-leads-${assigned ? "assigned" : "not-assigned"}-${rangeLabel}.csv`;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode("\uFEFFLead ID,Customer,Phone Number,Product,Status,Reason / Remark,Assigned To,Start Time,End Time,Call Back\n"));
      let page = 1;
      let loaded = 0;
      let total = 0;

      try {
        do {
          const { data, error } = await supabase.rpc("export_admin_leads", {
            p_assigned: assigned,
            p_page: page,
            p_limit: EXPORT_PAGE_SIZE,
            p_query: query,
            p_agent_id: assigned && agentId ? agentId : null,
            p_status: status || null,
            p_product: product || null,
            p_from: from,
            p_to: to,
          });
          if (error || !data) {
            throw new Error(error?.message || "Could not export leads.");
          }

          const payload = data as { total: number; rows: AdminLeadRow[] };
          total = payload.total;
          const rows = payload.rows ?? [];
          if (rows.length === 0) break;
          controller.enqueue(encoder.encode(`${rows.map(csvRow).join("\n")}\n`));
          loaded += rows.length;
          page += 1;
        } while (loaded < total);

        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
