export const guides: Record<string, string[]> = {
  login: [
    "Agents can self-register, then wait for Admin approval.",
    "Approved and active agents can sign in and open the call desk.",
    "Pending accounts see Waiting for Admin approval.",
  ],
  signup: [
    "Use a real email and a password of at least 8 characters.",
    "New accounts start as Pending and cannot fetch leads yet.",
    "Admin must Accept the signup before the agent can work.",
  ],
  pending: [
    "Your signup is waiting for Admin approval.",
    "You cannot fetch or save leads until Admin accepts the account.",
    "If Admin rejects the signup, the account is removed.",
  ],
  "admin-db": [
    "Handled Leads = New Leads assigned today + due Call Back Leads from earlier days.",
    "A same-day callback stays a New Lead, not a Call Back Lead.",
    "Conversion Rate = Orders today / Handled Leads today.",
    "Today's Call Backs are callbacks created today. Past Call Backs Done were scheduled earlier and handled today.",
  ],
  "admin-agents": [
    "Pending signups can be Accepted or Rejected.",
    "Accept sets the agent Approved and Active.",
    "Reject permanently removes the pending agent.",
    "Access Toggle enables or disables an approved agent.",
  ],
  "admin-leads": [
    "Use Assigned / Not Assigned to switch the lead list.",
    "Each lead keeps the product name with Name and Phone Number.",
    "Phone numbers are decrypted for Admin review.",
    "Start Time is when the agent first received the lead. End Time is when the last assignment was saved.",
    "Call Back Details show status and the scheduled date and time.",
  ],
  "admin-callbacks": [
    "Today shows scheduled Call Backs due today.",
    "Past plus a date shows Call Backs for that earlier day.",
    "Not Answered retries stay on the Leads list.",
    "Status is Pending, Completed, or Overdue.",
  ],
  "agent-db": [
    "Orders split into New Lead Orders and Call Back Orders.",
    "Handled Leads = New Leads assigned today + due Call Back Leads from earlier days.",
    "Conversion Rate = Orders / Handled Leads.",
    "Calls show Answered and Total.",
    "Analytics shows your call activity, outcomes, and product results for Today, 7 Days, or 30 Days.",
  ],
  "agent-active": [
    "Fetch one lead at a time. The next fetch stays locked until you save.",
    "The lead card shows Name, Phone Number, and Product.",
    "The toggle switches Available and Break. Break blocks Fetch Lead.",
    "Priority is due Call Backs, then Not Answered retries, then fresh New Leads.",
    "Not Answered retries after 2 hours, then 24 hours, then Unreachable at attempt 3.",
    "Other requires a remark. Call Back requires a future date and time.",
  ],
  "agent-history": [
    "History shows your own leads from today and the past 3 days.",
    "Handled Leads on Dashboard match these History clients for today, including a lead still In Progress.",
    "Lead Type is New or Call Back. A same-day Call Back stays New.",
    "Call Timeline lists each saved call in time order.",
  ],
  "agent-callbacks": [
    "This list shows your scheduled Call Backs only.",
    "Not Answered retries stay in History and return through Fetch Lead.",
    "Each Call Back here matches a History row with Status Call Back.",
    "Phone numbers are shown so you can prepare the next call.",
  ],
};
