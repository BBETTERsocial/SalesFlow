export type Remark = {
  outcome: string;
  remark: string;
  created_at: string;
};

export type BreakType = "break_1" | "break_2" | "lunch" | "follow_up_ndr" | "meeting";

export type DayTime = {
  available_seconds: number;
  break_seconds: number;
  idle_seconds: number;
  presence: "available" | "on_break";
  break_type: BreakType | null;
  break_label: string;
  break_started_at: string | null;
  break_allowed_seconds: number | null;
  break_consumed_seconds?: number;
  idle_started_at: string | null;
  idle_after?: string | null;
  wrap_up_remaining_seconds?: number | null;
  breaks_used: BreakType[];
  break_remaining?: Partial<Record<BreakType, number>>;
  can_cancel_break?: boolean;
  cancel_remaining_seconds?: number | null;
};

export type SessionProfile = {
  id: string;
  full_name: string;
  email: string;
  role: "admin" | "agent";
  is_active: boolean;
  approval_status: "PENDING" | "APPROVED";
  presence: "available" | "on_break";
};

export type ActiveLead = {
  lead_id: number;
  customer_id: number;
  assignment_id: number;
  assigned_at: string;
  submit_by?: string;
  product: string;
  enquiry: string | null;
  source: string | null;
  status: string;
  attempt_count: number;
  language: string | null;
  customer_name: string | null;
  phone: string | null;
  promised_callback_at: string | null;
  last_remark: string | null;
  lead_type: "UNIQUE" | "CALL_BACK" | "RETRY";
  last_attempt_at: string | null;
  prior_remarks: Remark[];
};

export type AgentHome = {
  profile: {
    id: string;
    full_name: string;
    email: string;
    presence: "available" | "on_break";
    break_type?: BreakType | null;
    break_started_at?: string | null;
    idle_started_at?: string | null;
    idle_after?: string | null;
  };
  day_time?: DayTime;
  submit_limit_seconds?: number;
  active_lead: ActiveLead | null;
  next_callback_at: string | null;
};

export type DayMetrics = {
  unique_leads: number;
  callback_leads: number;
  handled_leads: number;
  unique_orders: number;
  callback_orders: number;
  orders: number;
  answered_calls: number;
  total_calls: number;
  unique_calls: number;
  todays_callbacks: number;
  past_callbacks_done: number;
  conversion: number | null;
};

export type AdminDashboard = {
  orders_today: number;
  conversion: number | null;
  unique_leads: number;
  callback_leads: number;
  total_leads: number;
  unique_calls: number;
  todays_callbacks: number;
  past_callbacks_done: number;
};

export type PendingAgent = {
  id: string;
  full_name: string;
  email: string;
  created_at: string;
};

export type AgentLoginSession = {
  id: number;
  logged_in_at: string;
  logged_out_at: string | null;
};

export type AdminAgentRow = {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  activity: string;
  day_time?: DayTime;
  login_sessions?: AgentLoginSession[];
  metrics: DayMetrics;
};

export type AdminAgentsResponse = {
  pending: PendingAgent[];
  total: number;
  rows: AdminAgentRow[];
};

export type AdminLeadRow = {
  lead_id: number;
  name: string | null;
  phone: string;
  product: string;
  status: string;
  reason: string | null;
  assigned_to: string | null;
  assigned_start_at: string | null;
  assigned_end_at: string | null;
  assigned_in_progress: boolean;
  callback_status: string;
  callback_at: string | null;
};

export type AdminLeadsResponse = {
  total: number;
  page: number;
  limit: number;
  rows: AdminLeadRow[];
  statuses?: string[];
  products?: string[];
};

export type AdminCallbackRow = {
  lead_id: number;
  name: string | null;
  phone: string;
  agent_name: string;
  callback_at: string;
  reason: string | null;
  kind?: "callback" | "retry";
  status: "Pending" | "Completed" | "Overdue";
};

export type AgentHistoryRow = {
  lead_id: number;
  name: string | null;
  phone: string;
  lead_type: "Unique" | "New" | "Call Back";
  status: string;
  timeline: string[] | null;
};

export type AgentCallbackRow = {
  lead_id: number;
  name: string | null;
  phone: string;
  first_called: string | null;
  reason: string | null;
  callback_at: string;
  kind?: "callback" | "retry";
};

export type LeaderboardRow = {
  agent_id: string;
  agent_name: string;
  orders: number;
  conversion: number | null;
  handled_leads: number;
  is_self: boolean;
};
