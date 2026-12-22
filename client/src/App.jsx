import { useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Employees from './pages/Employees.jsx';
import Attendance from './pages/Attendance.jsx';
import Leaves from './pages/Leaves.jsx';
import Certifications from './pages/Certifications.jsx';
import Sites from './pages/Sites.jsx';
import Payroll from './pages/Payroll.jsx';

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
};

export default function App() {
  const [activePage, setActivePage] = useState('dashboard');
  const meta = PAGE_META[activePage];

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
          <span className="badge badge-success">API Connected</span>
        </header>
        <main className="content">{renderPage()}</main>
      </div>
    </div>
  );
}
