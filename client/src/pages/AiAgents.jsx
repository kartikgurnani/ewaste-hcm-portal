import { useEffect, useState, useCallback } from 'react';
import { Bot, Send, RefreshCw, Terminal, FileJson } from 'lucide-react';
import { api } from '../api/client.js';
import Badge from '../components/Badge.jsx';

export default function AiAgents() {
  const [status, setStatus] = useState(null);
  const [activity, setActivity] = useState([]);
  const [prompt, setPrompt] = useState('Which EHS certifications are expired or expiring soon?');
  const [target, setTarget] = useState('claude');
  const [response, setResponse] = useState(null);
  const [mcpPreview, setMcpPreview] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [st, act] = await Promise.all([api.getAiAgentsStatus(), api.getAiActivity()]);
      setStatus(st);
      setActivity(act);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRunQuery = async (e) => {
    e.preventDefault();
    try {
      const res = target === 'claude'
        ? await api.chatClaude(prompt)
        : await api.queryM365Agent(prompt);
      setResponse({ target, res });
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleTestMcpList = async () => {
    try {
      const res = await api.callMcp('tools/list');
      setMcpPreview(res);
      load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!status) return <div className="empty-state">Loading AI agent connectors...</div>;

  const claude = status.agents.find((a) => a.id === 'claude_ai');
  const m365 = status.agents.find((a) => a.id === 'm365_agent');

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Bot size={20} style={{ color: 'var(--primary)' }} />
              <h2 className="card-title">Claude AI &amp; MCP Server</h2>
            </div>
            <Badge status={claude?.liveApiReady ? 'Configured' : 'Enabled'} />
          </div>
          <div className="provider-meta" style={{ marginBottom: 12 }}>
            <div>MCP Endpoint: <span className="mono">{claude?.mcpUrl}</span></div>
            <div>Model: <strong>{claude?.model}</strong></div>
            <div>Messages API: <strong>{claude?.liveApiReady ? 'Live Key Configured' : 'MCP Grounded Fallback'}</strong></div>
            <div>Auth Mode: <strong>{claude?.authRequired ? 'Bearer API Key Required' : 'Open (set MCP_API_KEY in prod)'}</strong></div>
          </div>
          <div className="code-block" style={{ marginBottom: 12 }}>
            {JSON.stringify(status.claudeConfigSnippet, null, 2)}
          </div>
          <button className="btn btn-secondary btn-sm" onClick={handleTestMcpList}>
            <Terminal size={14} /> Test MCP tools/list
          </button>
          {mcpPreview && (
            <div className="code-block" style={{ marginTop: 10 }}>
              {JSON.stringify(
                { toolCount: mcpPreview.result?.tools?.length, tools: mcpPreview.result?.tools?.map((t) => t.name) },
                null,
                2
              )}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Bot size={20} style={{ color: 'var(--primary)' }} />
              <h2 className="card-title">Microsoft 365 AI Agent / Copilot</h2>
            </div>
            <Badge status={m365?.entraConfigured ? 'Configured' : 'Enabled'} />
          </div>
          <div className="provider-meta" style={{ marginBottom: 12 }}>
            <div>Agent Webhook: <span className="mono">{m365?.agentUrl}</span></div>
            <div>OpenAPI 3.1 Spec: <a href="/api/ai/m365/openapi.json" target="_blank" rel="noreferrer">{m365?.openApiUrl}</a></div>
            <div>Declarative Manifest: <a href="/api/ai/m365/manifest.json" target="_blank" rel="noreferrer">{m365?.manifestUrl}</a></div>
            <div>Entra ID Auth: <strong>{m365?.entraConfigured ? 'Tenant/Client Configured' : 'Not configured yet'}</strong></div>
          </div>
          <div className="toolbar">
            <a className="btn btn-secondary btn-sm" href="/api/ai/m365/openapi.json" target="_blank" rel="noreferrer">
              <FileJson size={14} /> View OpenAPI Spec
            </a>
            <a className="btn btn-secondary btn-sm" href="/api/ai/m365/manifest.json" target="_blank" rel="noreferrer">
              <FileJson size={14} /> View Manifest
            </a>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Interactive Agent Console</h2>
          <span className="badge badge-info">{status.tools.length} HCM Tools Available</span>
        </div>
        <form onSubmit={handleRunQuery} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="form-field">
              <label>Agent Connector</label>
              <select className="select" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="claude">Claude (Messages / MCP Grounded)</option>
                <option value="m365">Microsoft 365 Copilot (Adaptive Card)</option>
              </select>
            </div>
            <div className="form-field">
              <label>Prompt</label>
              <input
                className="input"
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ask about certifications, leaves, payroll, S3/GCS/R2 docs, or WAF posture..."
              />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-sm">
              <Send size={14} /> Run Agent Query
            </button>
          </div>
        </form>

        {response && (
          <div style={{ marginTop: 14 }}>
            <div className="success-banner" style={{ marginBottom: 10 }}>
              <strong>Tool used:</strong> <span className="mono">{response.res.toolUsed}</span> ·{' '}
              {response.target === 'claude' ? response.res.reply : response.res.text}
            </div>
            <div className="code-block">
              {JSON.stringify(
                response.target === 'm365'
                  ? response.res.attachments?.[0]?.content
                  : response.res.data,
                null,
                2
              )}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">AI Agent Activity Audit Log</h2>
          <button className="btn btn-secondary btn-sm" onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Agent</th>
                <th>Action</th>
                <th>Tool</th>
                <th>Summary</th>
                <th>Latency</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {activity.map((row) => (
                <tr key={row.id}>
                  <td className="mono">{new Date(row.timestamp).toLocaleString()}</td>
                  <td><span className="mono">{row.agentType}</span></td>
                  <td className="mono">{row.action}</td>
                  <td className="mono">{row.toolName || '—'}</td>
                  <td>{row.summary}</td>
                  <td>{row.latencyMs}ms</td>
                  <td><Badge status={row.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
