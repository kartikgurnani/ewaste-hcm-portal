const VARIANT_MAP = {
  Active: 'success',
  Present: 'success',
  Approved: 'success',
  Valid: 'success',
  Compliant: 'success',
  Ready: 'success',
  Completed: 'info',
  Scheduled: 'neutral',
  'On Leave': 'warning',
  Pending: 'warning',
  Late: 'warning',
  'Expiring Soon': 'warning',
  'Audit Due': 'warning',
  Hold: 'warning',
  Expired: 'danger',
  Rejected: 'danger',
  Inactive: 'danger',
};

export default function Badge({ status }) {
  const variant = VARIANT_MAP[status] || 'neutral';
  return <span className={`badge badge-${variant}`}>{status}</span>;
}
