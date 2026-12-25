import { useEffect, useState } from 'react';
import { api } from './api/client.js';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Employees from './pages/Employees.jsx';
import Attendance from './pages/Attendance.jsx';
import Leaves from './pages/Leaves.jsx';
import Certifications from './pages/Certifications.jsx';
import Sites from './pages/Sites.jsx';
import Payroll from './pages/Payroll.jsx';
import Security from './pages/Security.jsx';
import Storage from './pages/Storage.jsx';
import AiAgents from './pages/AiAgents.jsx';

const PAGE_META = {
  dashboard: {
    title: 'Workforce & EHS Dashboard',
    subtitle: 'Live overview of recycling staff, shift coverage, and R2v3/e-Stewards compliance',
  },
  employees: {
    title: 'Employees Directory',
    subtitle: 'Manage technicians, HazMat specialists, fleet drivers, and HR records',
  },
  attendance: {
    title: 'Attendance & Shifts',
    subtitle: 'Monitor morning, afternoon, and night shift coverage across facilities',
  },
  leaves: {
    title: 'Leave Requests',
    subtitle: 'Review annual, sick, casual, and post-HazMat safety rest requests',
  },
  certifications: {
    title: 'EHS Safety Certifications',
    subtitle: 'Track R2v3, e-Stewards, OSHA HAZWOPER, and battery handling credentials',
  },
  sites: {
    title: 'Recycling & Collection Sites',
    subtitle: 'Facility capacity, utilization, and assigned workforce headcount',
  },
  payroll: {
    title: 'Payroll & Hazard Pay',
    subtitle: 'Monthly compensation preview including hazard allowances and overtime',
  },
  security: {
    title: 'Edge, WAF & Bot Security',
    subtitle: 'Akamai GTM/WAF, Cloudflare CDN, Azure Front Door/WAF, GCP Cloud Armor & reCAPTCHA',
  },
  storage: {
    title: 'Cloud Storage & Documents Vault',
    subtitle: 'Compliance artifacts across Amazon S3, Google Cloud Storage (GCS), and Cloudflare R2',
  },
  'ai-agents': {
    title: 'AI Agents (Claude & M365 Copilot)',
    subtitle: 'Model Context Protocol (MCP) server for Claude and OpenAPI/Adaptive Cards for M365',
  },
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const [health, setHealth] = useState({ status: 'checking', edgeProvider: '' });
  const meta = PAGE_META[activePage];

  useEffect(() => {
    api
      .getHealth()
      .then((res) => setHealth({ status: 'ok', edgeProvider: res.edgeProvider || 'direct' }))
      .catch(() => setHealth({ status: 'offline', edgeProvider: '' }));
  }, []);

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <Dashboard onNavigate={setActivePage} />;
      case 'employees':
        return <Employees />;
      case 'attendance':
        return <Attendance />;
      case 'leaves':
        return <Leaves />;
      case 'certifications':
        return <Certifications />;
      case 'sites':
        return <Sites />;
      case 'payroll':
        return <Payroll />;
      case 'security':
        return <Security />;
      case 'storage':
        return <Storage />;
      case 'ai-agents':
        return <AiAgents />;
      default:
        return <Dashboard onNavigate={setActivePage} />;
    }
  };

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onSelect={setActivePage} />
      <div className="main-area">
        <header className="topbar">
          <div>
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>
          <div className="toolbar">
            {health.edgeProvider && health.edgeProvider !== 'direct' && (
              <span className="badge badge-info">Edge: {health.edgeProvider}</span>
            )}
            <span
              className={`badge ${
                health.status === 'ok'
                  ? 'badge-success'
                  : health.status === 'offline'
                  ? 'badge-danger'
                  : 'badge-neutral'
              }`}
            >
              {health.status === 'ok'
                ? 'API Connected'
                : health.status === 'offline'
                ? 'API Offline'
                : 'Checking API...'}
            </span>
          </div>
        </header>
        <main className="content">{renderPage()}</main>
      </div>
    </div>
  );
}
