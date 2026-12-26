import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarDays,
  ShieldCheck,
  Factory,
  Wallet,
  Recycle,
  ShieldAlert,
  Cloud,
  Bot,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'attendance', label: 'Attendance & Shifts', icon: Clock },
  { id: 'leaves', label: 'Leave Requests', icon: CalendarDays },
  { id: 'certifications', label: 'EHS Certifications', icon: ShieldCheck },
  { id: 'sites', label: 'Recycling Sites', icon: Factory },
  { id: 'payroll', label: 'Payroll & Hazard Pay', icon: Wallet },
  { id: 'security', label: 'Edge & Security', icon: ShieldAlert },
  { id: 'storage', label: 'Cloud Storage', icon: Cloud },
  { id: 'ai-agents', label: 'AI Agents', icon: Bot },
];

export default function Sidebar({ activePage, onSelect }) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-icon">
          <Recycle size={20} />
        </div>
        <div>
          <div className="brand-title">EcoRecycle HCM</div>
          <div className="brand-sub">E-Waste Workforce Ops</div>
        </div>
      </div>

      <nav className="nav-list">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item ${activePage === id ? 'active' : ''}`}
            onClick={() => onSelect(id)}
          >
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <strong>R2v3 &amp; e-Stewards</strong>
        <div>Workforce Compliance Mode</div>
      </div>
    </aside>
  );
}
