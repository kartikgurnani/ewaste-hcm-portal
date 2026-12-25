import { Router } from 'express';
import { db } from '../data/db.js';
import {
  getAllIntegrations,
  getRawIntegration,
  updateIntegration,
  timingSafeEqualStr,
} from '../services/configStore.js';
import { logAgentActivity } from '../services/securityLog.js';
import {
  AI_TOOL_DEFINITIONS,
  executeAiTool,
  buildM365AdaptiveCard,
  buildM365OpenApiSpec,
  buildM365DeclarativeManifest,
  resolveIntentFromQuery,
  summarizeToolResult,
  getClaudeRuntimeSettings,
} from '../services/aiTools.js';

const router = Router();

function getBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:4000';
  return `${proto}://${host}`;
}

function checkAgentAuth(req, res, next) {
  const expectedKey = process.env.MCP_API_KEY || process.env.AI_AGENT_API_KEY || '';
  if (!expectedKey) return next();

  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const apiKeyHeader = req.headers['x-api-key'] || '';
  const supplied = bearer || (typeof apiKeyHeader === 'string' ? apiKeyHeader.trim() : '');

  if (!supplied || !timingSafeEqualStr(supplied, expectedKey)) {
    return res.status(401).json({ error: 'Unauthorized: valid AI agent Bearer token or X-API-Key required.' });
  }
  return next();
}

router.get('/agents/status', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const claudeSettings = getClaudeRuntimeSettings();
  const agents = getAllIntegrations()
    .filter((i) => i.category === 'ai')
    .map((item) => {
      if (item.id === 'claude_ai') {
        return {
          ...item,
          liveApiReady: claudeSettings.apiKeyConfigured,
          model: claudeSettings.model,
          mcpUrl: `${baseUrl}/api/ai/mcp`,
          chatUrl: `${baseUrl}/api/ai/claude/chat`,
          authRequired: Boolean(process.env.MCP_API_KEY || process.env.AI_AGENT_API_KEY),
        };
      }
      return {
        ...item,
        entraConfigured: Boolean(
          (process.env.AZURE_AD_TENANT_ID || item.config?.tenantId) &&
          (process.env.AZURE_AD_CLIENT_ID || item.config?.clientId)
        ),
        openApiUrl: `${baseUrl}/api/ai/m365/openapi.json`,
        manifestUrl: `${baseUrl}/api/ai/m365/manifest.json`,
        agentUrl: `${baseUrl}/api/ai/m365/agent`,
      };
    });

  const stats = db.prepare(`
    SELECT agentType, COUNT(*) AS calls, ROUND(AVG(latencyMs)) AS avgLatencyMs
    FROM agent_activity
    GROUP BY agentType
  `).all();

  res.json({
    agents,
    tools: AI_TOOL_DEFINITIONS,
    stats,
    claudeConfigSnippet: {
      mcpServers: {
        'ecorecycle-hcm': {
          url: `${baseUrl}/api/ai/mcp`,
          transport: 'http',
          headers: {
            Authorization: 'Bearer <YOUR_MCP_API_KEY_IF_ENABLED>',
          },
        },
      },
    },
  });
});

router.put('/agents/:id', (req, res) => {
  const { id } = req.params;
  if (!['claude_ai', 'm365_agent'].includes(id)) {
    return res.status(404).json({ error: 'AI agent integration not found.' });
  }
  const updated = updateIntegration(id, req.body || {});
  res.json(updated);
});

router.get('/activity', (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  const rows = db
    .prepare('SELECT * FROM agent_activity ORDER BY timestamp DESC LIMIT ?')
    .all(limit);
  res.json(rows);
});

/**
 * Model Context Protocol (MCP) JSON-RPC 2.0 endpoint for Claude Desktop / Claude Code / MCP clients.
 */
router.post('/mcp', checkAgentAuth, (req, res) => {
  const started = Date.now();
  const { jsonrpc = '2.0', id = null, method, params = {} } = req.body || {};

  if (jsonrpc !== '2.0' || !method) {
    return res.status(400).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
    });
  }

  const claudeSettings = getClaudeRuntimeSettings();

  if (method === 'initialize') {
    logAgentActivity({
      agentType: 'claude_mcp',
      action: 'initialize',
      summary: `MCP client connected (${params.clientInfo?.name || 'unknown'})`,
      latencyMs: Date.now() - started,
      requestId: req.edgeContext?.requestId,
    });
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
        },
        serverInfo: {
          name: 'ecorecycle-hcm-mcp',
          version: '1.0.0',
        },
      },
    });
  }

  if (method === 'notifications/initialized') {
    return res.status(204).end();
  }

  if (method === 'ping') {
    return res.json({ jsonrpc: '2.0', id, result: {} });
  }

  if (method === 'tools/list') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        tools: AI_TOOL_DEFINITIONS.map(({ name, description, inputSchema }) => ({
          name,
          description,
          inputSchema,
        })),
      },
    });
  }

  if (method === 'resources/list') {
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        resources: [
          {
            uri: 'hcm://dashboard/summary',
            name: 'Workforce & EHS Dashboard Summary',
            mimeType: 'application/json',
          },
          {
            uri: 'hcm://security/posture',
            name: 'Edge, CDN, WAF & reCAPTCHA Posture',
            mimeType: 'application/json',
          },
        ],
      },
    });
  }

  if (method === 'resources/read') {
    const uri = params.uri;
    const toolMap = {
      'hcm://dashboard/summary': 'get_workforce_dashboard',
      'hcm://security/posture': 'get_security_posture',
    };
    const mappedTool = toolMap[uri];
    if (!mappedTool) {
      return res.json({
        jsonrpc: '2.0',
        id,
        error: { code: -32002, message: `Resource not found: ${uri}` },
      });
    }
    const payload = executeAiTool(mappedTool);
    return res.json({
      jsonrpc: '2.0',
      id,
      result: {
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(payload, null, 2) }],
      },
    });
  }

  if (method === 'tools/call') {
    const { name, arguments: toolArgs = {} } = params;
    try {
      const output = executeAiTool(name, toolArgs, { allowWrite: claudeSettings.allowWriteTools });
      const summary = summarizeToolResult(name, output);
      logAgentActivity({
        agentType: 'claude_mcp',
        action: 'tools/call',
        toolName: name,
        summary,
        status: 'Success',
        latencyMs: Date.now() - started,
        requestId: req.edgeContext?.requestId,
      });
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            { type: 'text', text: summary },
            { type: 'text', text: JSON.stringify(output, null, 2) },
          ],
          isError: false,
        },
      });
    } catch (err) {
      logAgentActivity({
        agentType: 'claude_mcp',
        action: 'tools/call',
        toolName: name,
        summary: err.message,
        status: 'Error',
        latencyMs: Date.now() - started,
        requestId: req.edgeContext?.requestId,
      });
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: `Error executing ${name}: ${err.message}` }],
          isError: true,
        },
      });
    }
  }

  return res.json({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
});

/**
 * Direct Claude (Anthropic) Messages API endpoint grounded with live HCM context.
 */
router.post('/claude/chat', checkAgentAuth, async (req, res) => {
  const started = Date.now();
  const { message = '', tool = '' } = req.body || {};
  if (!message && !tool) {
    return res.status(400).json({ error: 'message or tool is required.' });
  }

  const chosenTool = tool || resolveIntentFromQuery(message);
  const contextData = executeAiTool(chosenTool);
  const groundedSummary = summarizeToolResult(chosenTool, contextData);
  const settings = getClaudeRuntimeSettings();

  if (settings.apiKeyConfigured) {
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': settings.apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: settings.model,
          max_tokens: 600,
          system: 'You are EcoRecycle HCM Assistant for an E-Waste recycling company. Answer concisely using the provided live JSON tool output.',
          messages: [
            {
              role: 'user',
              content: `Question: ${message || chosenTool}\n\nLive HCM data (${chosenTool}):\n${JSON.stringify(contextData)}`,
            },
          ],
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error?.message || `Anthropic API returned HTTP ${response.status}`);
      }
      const replyText = data.content?.[0]?.text || groundedSummary;
      logAgentActivity({
        agentType: 'claude_api',
        action: 'messages/create',
        toolName: chosenTool,
        summary: `Answered via ${settings.model}`,
        status: 'Success',
        latencyMs: Date.now() - started,
        requestId: req.edgeContext?.requestId,
      });
      return res.json({
        mode: 'live_anthropic',
        model: settings.model,
        toolUsed: chosenTool,
        reply: replyText,
        data: contextData,
      });
    } catch (err) {
      logAgentActivity({
        agentType: 'claude_api',
        action: 'messages/create',
        toolName: chosenTool,
        summary: err.message,
        status: 'Error',
        latencyMs: Date.now() - started,
        requestId: req.edgeContext?.requestId,
      });
      return res.status(502).json({ error: `Claude API error: ${err.message}` });
    }
  }

  logAgentActivity({
    agentType: 'claude_mcp',
    action: 'local_grounded_query',
    toolName: chosenTool,
    summary: groundedSummary.slice(0, 140),
    status: 'Success',
    latencyMs: Date.now() - started,
    requestId: req.edgeContext?.requestId,
  });

  return res.json({
    mode: 'local_grounded',
    model: settings.model,
    toolUsed: chosenTool,
    reply: `${groundedSummary}\n\n(Configure ANTHROPIC_API_KEY to enable live Claude Messages API synthesis; live MCP tool grounding is already active.)`,
    data: contextData,
  });
});

/**
 * Microsoft 365 Copilot / Declarative Agent specs & Adaptive Card query handler.
 */
router.get('/m365/openapi.json', (req, res) => {
  res.json(buildM365OpenApiSpec(getBaseUrl(req)));
});

router.get('/m365/manifest.json', (req, res) => {
  res.json(buildM365DeclarativeManifest(getBaseUrl(req)));
});

function handleM365AgentQuery(req, res) {
  const started = Date.now();
  const query = req.body?.query || req.body?.text || req.body?.message || '';
  const explicitTool = req.body?.tool || '';
  if (!query && !explicitTool) {
    return res.status(400).json({ error: 'query (or text/tool) is required.' });
  }

  const m365Row = getRawIntegration('m365_agent');
  const m365Cfg = m365Row?.config || {};
  const toolName = explicitTool || resolveIntentFromQuery(query);
  const data = executeAiTool(toolName);
  const summary = summarizeToolResult(toolName, data);

  const facts = Array.isArray(data)
    ? data.slice(0, 6).map((item, idx) => ({
        label: item.name || item.code || item.employeeName || item.title || `#${idx + 1}`,
        value: item.status || item.storageStatus || item.type || `${item.currentUtilizationPct ?? ''}%`,
      }))
    : Object.entries(data)
        .filter(([, v]) => typeof v !== 'object')
        .slice(0, 6)
        .map(([k, v]) => ({ label: k, value: String(v) }));

  const adaptiveCard = buildM365AdaptiveCard({
    title: 'EcoRecycle HCM Copilot',
    subtitle: `Tool: ${toolName}`,
    summary,
    facts,
  });

  logAgentActivity({
    agentType: 'm365_copilot',
    action: 'agent/query',
    toolName,
    summary: summary.slice(0, 140),
    status: 'Success',
    latencyMs: Date.now() - started,
    requestId: req.edgeContext?.requestId,
  });

  res.json({
    agent: 'm365_copilot',
    audience: process.env.AZURE_AD_AUDIENCE || m365Cfg.audience || 'api://ecorecycle-hcm-agent',
    toolUsed: toolName,
    text: summary,
    data,
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: adaptiveCard,
      },
    ],
  });
}

router.post('/m365/agent', checkAgentAuth, handleM365AgentQuery);
router.post('/m365/messages', checkAgentAuth, handleM365AgentQuery);

export default router;
