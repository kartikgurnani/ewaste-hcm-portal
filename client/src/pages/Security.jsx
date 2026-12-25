import { useEffect, useState, useCallback } from 'react';
import { ShieldAlert, Globe, Lock, RefreshCw, Settings, Zap, CheckCircle2 } from 'lucide-react';
import { api } from '../api/client.js';
import StatCard from '../components/StatCard.jsx';
import Badge from '../components/Badge.jsx';
import Modal from '../components/Modal.jsx';

const CATEGORY_LABEL = {
  edge: 'Edge / Traffic',
  cdn: 'CDN',
  waf: 'WAF',
  bot: 'Bot / reCAPTCHA',
};

export default function Security() {
  const [data, setData] = useState(null);
  const [events, setEvents] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState(null);
  const [wafSample, setWafSample] = useState("' OR 1=1 --");
  const [wafProvider, setWafProvider] = useState('akamai_waf');
  const [wafResult, setWafResult] = useState(null);
  const [recaptchaToken, setRecaptchaToken] = useState('test-valid-token');
  const [recaptchaResult, setRecaptchaResult] = useState(null);

  const load = useCallback(async () => {
    try {
      const [prov, ev] = await Promise.all([
        api.getSecurityProviders(),
        api.getSecurityEvents(actionFilter ? { action: actionFilter } : {}),
      ]);
      setData(prov);
      setEvents(ev);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [actionFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleToggleEnabled = async (provider) => {
    try {
      await api.updateSecurityProvider(provider.id, { enabled: !provider.enabled });
      setNotice(`${provider.name} ${!provider.enabled ? 'enabled' : 'set to standby'}.`);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    try {
      await api.updateSecurityProvider(editing.id, {
        enabled: editing.enabled,
        mode: editing.mode,
        config: editing.config,
      });
      setNotice(`Saved settings for ${editing.name}.`);
      setEditing(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePurgeCloudflare = async () => {
    try {
      const res = await api.purgeCloudflareCache({ files: ['/api/dashboard', '/api/sites'] });
      setNotice(res.message || `Cloudflare cache purge completed (${res.source}).`);
      load();
    } catch (e) {
      setError(e.message);
    }
  };

  const handleWafTest = async (e) => {
    e.preventDefault();
    try {
      const res = await api.inspectWafSample(wafSample, wafProvider);
      setWafResult(res);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleRecaptchaTest = async (e) => {
    e.preventDefault();
    try {
      const res = await api.verifyRecaptcha(recaptchaToken, 'hcm_portal_test');
      setRecaptchaResult(res);
      load();
    } catch (err) {
      setRecaptchaResult({ ok: false, reason: err.message, source: 'rejected' });
      load();
    }
  };

  if (!data) return <div className="empty-state">Loading edge &amp; WAF posture...</div>;

  const activeCount = data.providers.filter((p) => p.enabled || p.envActive).length;

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}
      {notice && <div className="success-banner">{notice}</div>}

      <div className="stats-grid">
        <StatCard
          label="Active Edge / WAF Controls"
          value={`${activeCount}/${data.providers.length}`}
          subtitle="Akamai, Cloudflare, Azure, GCP"
          icon={ShieldAlert}
        />
        <StatCard
          label="Security Events"
          value={data.stats.totalEvents}
          subtitle={`${data.stats.blockedCount} blocked · ${data.stats.flaggedCount} flagged`}
          icon={Lock}
        />
        <StatCard
          label="reCAPTCHA Challenges"
          value={data.stats.challengedCount}
          subtitle={`Mode: ${data.recaptcha.mode} (${data.recaptcha.liveReady ? 'live' : 'dry-run'})`}
          icon={CheckCircle2}
        />
        <StatCard
          label="Akamai GTM Region"
          value={data.gtmHealth.activeRegion}
          subtitle={`${data.gtmHealth.datacenters.length} healthy datacenters`}
          icon={Globe}
        />
      </div>

      <div className="grid-3">
        {data.providers.map((p) => {
          const isActive = p.enabled || p.envActive;
          return (
            <div className="provider-card" key={p.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{p.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {CATEGORY_LABEL[p.category] || p.category}
                  </div>
                </div>
                <Badge status={isActive ? 'Enabled' : 'Standby'} />
              </div>

              <div className="provider-meta">
                <div>Mode: <strong>{p.mode}</strong> {p.envActive ? '(env)' : ''}</div>
                {p.config.propertyDomain && <div>Domain: <span className="mono">{p.config.propertyDomain}</span></div>}
                {p.config.policyId && <div>Policy: <span className="mono">{p.config.policyId}</span></div>}
                {p.config.policyName && <div>Policy: <span className="mono">{p.config.policyName}</span></div>}
                {p.config.securityPolicy && <div>Policy: <span className="mono">{p.config.securityPolicy}</span></div>}
                {p.config.routingDomain && <div>Front Door: <span className="mono">{p.config.routingDomain}</span></div>}
                {p.config.edgeCacheTtlSec !== undefined && <div>Edge Cache TTL: {p.config.edgeCacheTtlSec}s</div>}
                {p.config.scoreThreshold !== undefined && <div>Score Threshold: {p.config.scoreThreshold}</div>}
              </div>

              <div className="toolbar" style={{ marginTop: 'auto' }}>
                <button className="btn btn-secondary btn-sm" onClick={() => handleToggleEnabled(p)}>
                  {p.enabled ? 'Disable' : 'Enable'}
                </button>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditing({ ...p, config: { ...p.config } })}
                >
                  <Settings size={13} /> Configure
                </button>
                {p.id === 'cloudflare_cdn' && (
                  <button className="btn btn-primary btn-sm" onClick={handlePurgeCloudflare}>
                    <RefreshCw size={13} /> Purge Cache
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">WAF Signature Tester</h2>
            <span className="badge badge-info">{data.wafRules.length} Active Rules</span>
          </div>
          <form onSubmit={handleWafTest} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-grid">
              <div className="form-field">
                <label>WAF Provider Attribution</label>
                <select className="select" value={wafProvider} onChange={(e) => setWafProvider(e.target.value)}>
                  <option value="akamai_waf">Akamai WAF</option>
                  <option value="azure_waf">Azure WAF</option>
                  <option value="gcp_waf">GCP Cloud Armor</option>
                  <option value="cloudflare_cdn">Cloudflare CDN</option>
                </select>
              </div>
              <div className="form-field">
                <label>Sample Input / Query</label>
                <input
                  className="input"
                  value={wafSample}
                  onChange={(e) => setWafSample(e.target.value)}
                  placeholder="Try <script>alert(1)</script> or ' OR 1=1 --"
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary btn-sm">
                <Zap size={14} /> Run WAF Inspection
              </button>
            </div>
          </form>
          {wafResult && (
            <div className="code-block" style={{ marginTop: 12 }}>
              {JSON.stringify({ matched: wafResult.matched, rule: wafResult.rule }, null, 2)}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">GCP reCAPTCHA Verification Tester</h2>
            <Badge status={data.recaptcha.liveReady ? 'Configured' : 'Standby'} />
          </div>
          <form onSubmit={handleRecaptchaTest} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="form-field">
              <label>Token (use "bot-test" to simulate low score in dry-run)</label>
              <input
                className="input"
                value={recaptchaToken}
                onChange={(e) => setRecaptchaToken(e.target.value)}
              />
            </div>
            <div>
              <button type="submit" className="btn btn-primary btn-sm">
                <CheckCircle2 size={14} /> Verify Token
              </button>
            </div>
          </form>
          {recaptchaResult && (
            <div className="code-block" style={{ marginTop: 12 }}>
              {JSON.stringify(recaptchaResult, null, 2)}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Edge &amp; WAF Security Audit Log</h2>
          <div className="toolbar">
            <select
              className="select"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
            >
              <option value="">All Actions</option>
              <option value="ALLOWED">Allowed</option>
              <option value="FLAGGED">Flagged</option>
              <option value="CHALLENGED">Challenged</option>
              <option value="BLOCKED">Blocked</option>
            </select>
            <button className="btn btn-secondary btn-sm" onClick={load}>
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Provider</th>
                <th>Action</th>
                <th>Rule</th>
                <th>Reason</th>
                <th>Path</th>
                <th>Ray / Ref</th>
              </tr>
            </thead>
            <tbody>
              {events.map((ev) => (
                <tr key={ev.id}>
                  <td className="mono">{new Date(ev.timestamp).toLocaleString()}</td>
                  <td><span className="mono">{ev.provider}</span></td>
                  <td><Badge status={ev.action} /></td>
                  <td className="mono">{ev.ruleId || '—'}</td>
                  <td>{ev.reason}</td>
                  <td className="mono">{ev.method} {ev.path}</td>
                  <td className="mono">{ev.rayId || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal title={`Configure ${editing.name}`} onClose={() => setEditing(null)}>
          <form onSubmit={handleSaveConfig}>
            <div className="form-grid">
              <div className="form-field">
                <label>Enabled</label>
                <select
                  className="select"
                  value={editing.enabled ? 'true' : 'false'}
                  onChange={(e) => setEditing({ ...editing, enabled: e.target.value === 'true' })}
                >
                  <option value="true">Enabled</option>
                  <option value="false">Standby</option>
                </select>
              </div>
              <div className="form-field">
                <label>Mode</label>
                <select
                  className="select"
                  value={editing.mode}
                  onChange={(e) => setEditing({ ...editing, mode: e.target.value })}
                >
                  <option value="monitor">monitor</option>
                  <option value="enforce">enforce</option>
                  <option value="enabled">enabled</option>
                  <option value="disabled">disabled</option>
                </select>
              </div>
              {Object.entries(editing.config)
                .filter(([k]) => !k.endsWith('Configured'))
                .map(([key, val]) => (
                  <div className="form-field full" key={key}>
                    <label>{key}</label>
                    <input
                      className="input"
                      value={val ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          config: { ...editing.config, [key]: e.target.value },
                        })
                      }
                    />
                  </div>
                ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">Save Settings</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
