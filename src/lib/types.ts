export type Remark = {
  outcome: string;
  remark: string;
  created_at: string;
};

export type ActiveLead = {
  lead_id: number;
  customer_id: number;
  assignment_id: number;
  assigned_at: string;
  product: string;
  enquiry: string | null;
  source: string | null;
  status: string;
  attempt_count: number;
  language: string | null;
  customer_name: string | null;
  phone: string | null;
  promised_callback_at: string | null;
  prior_remarks: Remark[];
};

export type Followup = {
  id: number;
  lead_id: number;
  kind: string;
  due_at: string;
  last_remark: string | null;
};

export type AgentHome = {
  profile: {
    id: string;
    full_name: string;
    email: string;
    presence: "available" | "on_break";
  };
  active_lead: ActiveLead | null;
  followups: {
    overdue: Followup[];
    today: Followup[];
    upcoming: Followup[];
  };
  next_callback_at: string | null;
  stats: {
    handled_leads: number;
    callback: number;
    order_confirmed: number;
    no_answer: number;
    not_interested: number;
    wrong_number: number;
    other: number;
    confirmed_orders: number;
    confirmed_sales: number;
    conversion: number | null;
  };
};

export type AdminAgent = {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  presence: string;
  last_seen_at: string | null;
  status: "working" | "available" | "on_break" | "offline" | "disabled";
  current_lead_id: number | null;
  assigned_at: string | null;
  callbacks_due: number;
  orders_today: number;
  sales_today: number;
};

export type AdminOverview = {
  today: string;
  kpis: {
    available_leads: number;
    active_assignments: number;
    overdue_callbacks: number;
    confirmed_orders: number;
    confirmed_sales: number;
  };
  agents: AdminAgent[];
};

export type LeadRow = {
  lead_id: number;
  customer_name: string | null;
  phone: string;
  product: string;
  source: string | null;
  status: string;
  attempt_count: number;
  agent_name: string | null;
  created_at: string;
};

export type AdminFollowup = {
  id: number;
  lead_id: number;
  kind: string;
  due_at: string;
  last_remark: string | null;
  agent_id: string;
  agent_name: string;
  overdue: boolean;
  customer_name: string | null;
  phone: string;
  product: string;
};
