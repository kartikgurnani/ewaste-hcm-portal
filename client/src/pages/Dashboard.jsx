import { useEffect, useState } from 'react';
import { Users, ShieldCheck, CalendarDays, Factory, Clock, Wallet } from 'lucide-react';
import { api } from '../api/client.js';
import StatCard from '../components/StatCard.jsx';
import Badge from '../components/Badge.jsx';

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val || 0);

export default function Dashboard({ onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.getDashboard().then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="error-banner">{error}</div>;
  if (!data) return <div className="empty-state">Loading dashboard metrics...</div>;

  const { summary, departmentBreakdown, sites, recentAlerts } = data;
  const maxDept = Math.max(...departmentBreakdown.map((d) => d.count), 1);

  return (
    <div>
      <div className="stats-grid">
        <StatCard
          label="Active Workforce"
          value={summary.activeEmployees}
          subtitle={`${summary.totalEmployees} total · ${summary.onLeaveEmployees} on leave`}
          icon={Users}
        />
        <StatCard
          label="EHS Compliance"
          value={`${summary.complianceRatePct}%`}
          subtitle={`${summary.validCerts} valid · ${summary.expiringSoonCerts} expiring · ${summary.expiredCerts} expired`}
          icon={ShieldCheck}
        />
        <StatCard
          label="Present Today"
          value={summary.presentToday}
          subtitle={`${summary.totalOvertimeHours}h overtime logged`}
          icon={Clock}
        />
        <StatCard
          label="Pending Leaves"
          value={summary.pendingLeaves}
          subtitle="Awaiting manager action"
          icon={CalendarDays}
        />
        <StatCard
          label="Recycling Sites"
          value={summary.totalSites}
          subtitle="Active processing hubs"
          icon={Factory}
        />
        <StatCard
          label="Monthly Payroll"
          value={formatINR(summary.monthlyPayroll)}
          subtitle="Base + hazard allowances"
          icon={Wallet}
        />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Actionable Compliance &amp; Leave Alerts</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('certifications')}>
              View Certifications
            </button>
          </div>
          {recentAlerts.length === 0 ? (
            <div className="empty-state">All certifications and leaves are up to date.</div>
          ) : (
            <div className="alert-list">
              {recentAlerts.map((alert) => (
                <div className="alert-item" key={alert.id}>
                  <div>
                    <div className="alert-title">{alert.title}</div>
                    <div className="alert-detail">{alert.detail}</div>
                  </div>
                  <Badge
                    status={
                      alert.severity === 'danger'
                        ? 'Expired'
                        : alert.severity === 'warning'
                        ? 'Expiring Soon'
                        : 'Pending'
                    }
                  />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Headcount by Department</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('employees')}>
              Manage Staff
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {departmentBreakdown.map((item) => (
              <div key={item.department}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 5 }}>
                  <span>{item.department}</span>
                  <strong>{item.count} staff</strong>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${Math.round((item.count / maxDept) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Facility Staffing Overview</h2>
          <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('sites')}>
            All Sites
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Facility</th>
                <th>Type</th>
                <th>Assigned Staff</th>
                <th>Utilization</th>
                <th>Safety Status</th>
              </tr>
            </thead>
            <tbody>
              {sites.map((site) => (
                <tr key={site.id}>
                  <td><strong>{site.code}</strong></td>
                  <td>{site.name}</td>
                  <td>{site.type}</td>
                  <td>{site.staffCount}</td>
                  <td>{site.currentUtilizationPct}%</td>
                  <td><Badge status={site.safetyStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Platform Infrastructure &amp; AI Integrations</h2>
        </div>
        <div className="grid-3" style={{ marginBottom: 0 }}>
          <div className="alert-item">
            <div>
              <div className="alert-title">Edge, WAF &amp; Bot Security</div>
              <div className="alert-detail">Akamai GTM/WAF, Cloudflare CDN, Azure Front Door/WAF, GCP Armor &amp; reCAPTCHA</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('security')}>
              Open
            </button>
          </div>
          <div className="alert-item">
            <div>
              <div className="alert-title">Cloud Storage Vault</div>
              <div className="alert-detail">Amazon S3, Google Cloud Storage (GCS) &amp; Cloudflare R2</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('storage')}>
              Open
            </button>
          </div>
          <div className="alert-item">
            <div>
              <div className="alert-title">AI Agents</div>
              <div className="alert-detail">Claude MCP Server &amp; Microsoft 365 Copilot Agent</div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('ai-agents')}>
              Open
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
