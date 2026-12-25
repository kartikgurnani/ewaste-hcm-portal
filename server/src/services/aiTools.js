import { db, computeCertStatus, withTransaction } from '../data/db.js';
import { getAllIntegrations, getRawIntegration } from './configStore.js';

export const AI_TOOL_DEFINITIONS = [
  {
    name: 'get_workforce_dashboard',
    description: 'Returns live EcoRecycle HCM KPIs: headcount, EHS certification compliance rate, daily attendance, pending leaves, sites, and monthly payroll.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
  },
  {
    name: 'list_employees',
    description: 'Search and filter recycling workforce employees by name/email/role, department, siteId, or status.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search term for name, email, role, or employeeCode' },
        department: { type: 'string', description: 'Department filter (e.g., EHS & Safety, Operations, Logistics)' },
        status: { type: 'string', description: 'Employment status (Active or On Leave)' },
      },
    },
    readOnly: true,
  },
  {
    name: 'get_expiring_certifications',
    description: 'Lists R2v3, e-Stewards, OSHA HAZWOPER, and battery safety certifications that are Expired or Expiring Soon (or all when includeValid=true).',
    inputSchema: {
      type: 'object',
      properties: {
        includeValid: { type: 'boolean', description: 'Set true to return valid certifications as well' },
      },
    },
    readOnly: true,
  },
  {
    name: 'list_pending_leaves',
    description: 'Lists pending leave requests including post-HazMat Safety Rest requests awaiting manager approval.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
  },
  {
    name: 'get_site_utilization',
    description: 'Returns all recycling plants, refurbishment centers, HazMat vaults, and depots with staff counts and capacity utilization.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
  },
  {
    name: 'get_payroll_summary',
    description: 'Returns monthly payroll totals including base salary, hazard pay allowances, and overtime hours.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
  },
  {
    name: 'list_compliance_documents',
    description: 'Lists compliance documents stored across Amazon S3, Google Cloud Storage (GCS), Cloudflare R2, and local fallback vault.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', description: 'Filter by provider: aws_s3, gcp_storage, cloudflare_r2, or local' },
      },
    },
    readOnly: true,
  },
  {
    name: 'get_security_posture',
    description: 'Returns configuration posture for Akamai GTM, Akamai WAF, Cloudflare CDN, Azure Front Door, Azure WAF, GCP Cloud Armor, and GCP reCAPTCHA plus recent blocked/flagged events.',
    inputSchema: { type: 'object', properties: {} },
    readOnly: true,
  },
  {
    name: 'approve_or_reject_leave',
    description: 'Approves or rejects a pending leave request by ID and atomically deducts leave balance upon approval.',
    inputSchema: {
      type: 'object',
      properties: {
        leaveId: { type: 'string', description: 'Leave request ID (e.g., lv-2)' },
        status: { type: 'string', enum: ['Approved', 'Rejected'], description: 'Target decision' },
      },
      required: ['leaveId', 'status'],
    },
    readOnly: false,
  },
];

export function executeAiTool(toolName, args = {}, { allowWrite = true } = {}) {
  switch (toolName) {
    case 'get_workforce_dashboard': {
      const emp = db.prepare(`
        SELECT
          COUNT(*) AS totalEmployees,
          SUM(CASE WHEN status = 'Active' THEN 1 ELSE 0 END) AS activeEmployees,
          SUM(CASE WHEN status = 'On Leave' THEN 1 ELSE 0 END) AS onLeaveEmployees,
          COALESCE(SUM(baseSalary + hazardPayAllowance), 0) AS monthlyPayroll
        FROM employees
      `).get();
      const sites = db.prepare('SELECT COUNT(*) AS count FROM sites').get().count;
      const pendingLeaves = db.prepare("SELECT COUNT(*) AS count FROM leaves WHERE status = 'Pending'").get().count;
      const certs = db.prepare('SELECT expiryDate FROM certifications').all()
        .map((c) => computeCertStatus(c.expiryDate));
      const compliant = certs.filter((s) => s !== 'Expired').length;
      const complianceRatePct = certs.length ? Math.round((compliant / certs.length) * 100) : 100;
      return {
        totalEmployees: emp.totalEmployees,
        activeEmployees: emp.activeEmployees || 0,
        onLeaveEmployees: emp.onLeaveEmployees || 0,
        totalSites: sites,
        pendingLeaves,
        complianceRatePct,
        expiredCertifications: certs.filter((s) => s === 'Expired').length,
        expiringSoonCertifications: certs.filter((s) => s === 'Expiring Soon').length,
        monthlyPayroll: emp.monthlyPayroll || 0,
      };
    }

    case 'list_employees': {
      const conditions = [];
      const params = [];
      if (args.department) {
        conditions.push('e.department = ?');
        params.push(args.department);
      }
      if (args.status) {
        conditions.push('e.status = ?');
        params.push(args.status);
      }
      if (args.search) {
        const like = `%${String(args.search).toLowerCase()}%`;
        conditions.push('(LOWER(e.name) LIKE ? OR LOWER(e.role) LIKE ? OR LOWER(e.email) LIKE ? OR LOWER(e.employeeCode) LIKE ?)');
        params.push(like, like, like, like);
      }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      return db.prepare(`
        SELECT e.id, e.employeeCode, e.name, e.role, e.department, e.status, e.shift, s.code AS siteCode
        FROM employees e
        LEFT JOIN sites s ON s.id = e.siteId
        ${where}
        ORDER BY e.employeeCode ASC
      `).all(...params);
    }

    case 'get_expiring_certifications': {
      const rows = db.prepare(`
        SELECT c.id, c.name, c.issuer, c.certificateNumber, c.expiryDate, e.name AS employeeName
        FROM certifications c
        LEFT JOIN employees e ON e.id = c.employeeId
        ORDER BY c.expiryDate ASC
      `).all().map((r) => ({ ...r, status: computeCertStatus(r.expiryDate) }));
      return args.includeValid ? rows : rows.filter((r) => r.status !== 'Valid');
    }

    case 'list_pending_leaves': {
      return db.prepare(`
        SELECT l.id, l.type, l.startDate, l.endDate, l.days, l.reason, l.status, e.name AS employeeName, e.department
        FROM leaves l
        LEFT JOIN employees e ON e.id = l.employeeId
        WHERE l.status = 'Pending'
        ORDER BY l.appliedAt ASC
      `).all();
    }

    case 'get_site_utilization': {
      return db.prepare(`
        SELECT s.id, s.code, s.name, s.city, s.type, s.capacityTonsPerMonth, s.currentUtilizationPct, s.safetyStatus, COUNT(e.id) AS staffCount
        FROM sites s
        LEFT JOIN employees e ON e.siteId = s.id
        GROUP BY s.id
        ORDER BY s.code ASC
      `).all();
    }

    case 'get_payroll_summary': {
      const rows = db.prepare(`
        SELECT id, employeeCode, name, baseSalary, hazardPayAllowance
        FROM employees
        ORDER BY employeeCode ASC
      `).all();
      const baseTotal = rows.reduce((s, r) => s + r.baseSalary, 0);
      const hazardTotal = rows.reduce((s, r) => s + r.hazardPayAllowance, 0);
      const otRow = db.prepare('SELECT COALESCE(SUM(overtimeHours), 0) AS hours FROM attendance').get();
      return {
        headcount: rows.length,
        totalBaseSalary: baseTotal,
        totalHazardPay: hazardTotal,
        totalOvertimeHours: Number((otRow.hours || 0).toFixed(1)),
        estimatedGrossPayroll: baseTotal + hazardTotal,
      };
    }

    case 'list_compliance_documents': {
      if (args.provider) {
        return db.prepare(`
          SELECT id, title, fileName, category, provider, bucket, sizeBytes, storageStatus, uploadedAt
          FROM documents WHERE provider = ? ORDER BY uploadedAt DESC
        `).all(args.provider);
      }
      return db.prepare(`
        SELECT id, title, fileName, category, provider, bucket, sizeBytes, storageStatus, uploadedAt
        FROM documents ORDER BY uploadedAt DESC
      `).all();
    }

    case 'get_security_posture': {
      const providers = getAllIntegrations()
        .filter((i) => ['edge', 'waf', 'cdn', 'bot'].includes(i.category))
        .map(({ id, name, category, enabled, mode }) => ({ id, name, category, enabled, mode }));
      const eventStats = db.prepare(`
        SELECT action, COUNT(*) AS count FROM security_events GROUP BY action
      `).all();
      return { providers, eventStats };
    }

    case 'approve_or_reject_leave': {
      if (!allowWrite) {
        throw new Error('Write tools are disabled in AI agent configuration.');
      }
      const { leaveId, status } = args;
      if (!leaveId || !['Approved', 'Rejected'].includes(status)) {
        throw new Error('leaveId and status (Approved or Rejected) are required.');
      }
      return withTransaction(() => {
        const leave = db.prepare('SELECT * FROM leaves WHERE id = ?').get(leaveId);
        if (!leave) throw new Error(`Leave request ${leaveId} not found.`);
        if (leave.status !== 'Approved' && status === 'Approved') {
          const emp = db.prepare('SELECT id, leaveBalanceDays FROM employees WHERE id = ?').get(leave.employeeId);
          if (emp) {
            db.prepare('UPDATE employees SET leaveBalanceDays = ? WHERE id = ?')
              .run(Math.max(0, emp.leaveBalanceDays - leave.days), emp.id);
          }
        }
        db.prepare('UPDATE leaves SET status = ? WHERE id = ?').run(status, leaveId);
        return { id: leaveId, previousStatus: leave.status, status };
      });
    }

    default:
      throw new Error(`Unknown AI tool: ${toolName}`);
  }
}

export function buildM365AdaptiveCard({ title, subtitle, summary, facts = [] }) {
  return {
    type: 'AdaptiveCard',
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    version: '1.5',
    body: [
      {
        type: 'TextBlock',
        text: title,
        weight: 'Bolder',
        size: 'Medium',
        color: 'Accent',
      },
      ...(subtitle
        ? [{ type: 'TextBlock', text: subtitle, isSubtle: true, spacing: 'None', wrap: true }]
        : []),
      {
        type: 'TextBlock',
        text: summary,
        wrap: true,
        spacing: 'Medium',
      },
      ...(facts.length
        ? [
            {
              type: 'FactSet',
              facts: facts.map(({ label, value }) => ({ title: String(label), value: String(value) })),
            },
          ]
        : []),
    ],
  };
}

export function resolveIntentFromQuery(prompt = '') {
  const q = prompt.toLowerCase();
  if (/cert|r2v3|e-stewards|hazwoper|expir|battery/.test(q)) return 'get_expiring_certifications';
  if (/leave|safety rest|pto|time off/.test(q)) return 'list_pending_leaves';
  if (/payroll|salary|hazard pay|overtime/.test(q)) return 'get_payroll_summary';
  if (/site|facility|plant|vault|utilization/.test(q)) return 'get_site_utilization';
  if (/doc|s3|gcs|bucket|r2|storage|manifest|audit/.test(q)) return 'list_compliance_documents';
  if (/waf|akamai|cloudflare|azure|front door|recaptcha|security|ddos|gtm/.test(q)) return 'get_security_posture';
  if (/employee|staff|tech|driver|who/.test(q)) return 'list_employees';
  return 'get_workforce_dashboard';
}

export function summarizeToolResult(toolName, data) {
  if (toolName === 'get_workforce_dashboard') {
    return `${data.activeEmployees}/${data.totalEmployees} staff active across ${data.totalSites} recycling sites. EHS compliance is ${data.complianceRatePct}% (${data.expiredCertifications} expired, ${data.expiringSoonCertifications} expiring soon) with ${data.pendingLeaves} pending leave requests.`;
  }
  if (toolName === 'get_expiring_certifications') {
    if (!data.length) return 'All EHS safety certifications are currently valid.';
    return `Found ${data.length} certification(s) needing attention: ${data.map((c) => `${c.name} (${c.employeeName}, ${c.status})`).join('; ')}.`;
  }
  if (toolName === 'list_pending_leaves') {
    if (!data.length) return 'No pending leave requests right now.';
    return `${data.length} pending leave request(s): ${data.map((l) => `${l.employeeName} — ${l.type} (${l.days}d)`).join('; ')}.`;
  }
  if (toolName === 'get_payroll_summary') {
    return `Payroll covers ${data.headcount} employees: ₹${data.estimatedGrossPayroll.toLocaleString('en-IN')} gross (₹${data.totalBaseSalary.toLocaleString('en-IN')} base + ₹${data.totalHazardPay.toLocaleString('en-IN')} hazard pay), ${data.totalOvertimeHours}h overtime logged.`;
  }
  if (toolName === 'get_site_utilization') {
    return data.map((s) => `${s.code}: ${s.currentUtilizationPct}% (${s.staffCount} staff, ${s.safetyStatus})`).join(' · ');
  }
  if (toolName === 'list_compliance_documents') {
    return `${data.length} compliance document(s) indexed across cloud storage providers.`;
  }
  if (toolName === 'get_security_posture') {
    const active = data.providers.filter((p) => p.enabled).map((p) => p.name);
    return active.length
      ? `Active edge/WAF controls: ${active.join(', ')}.`
      : `All ${data.providers.length} edge/WAF/reCAPTCHA providers are registered in standby/monitor mode.`;
  }
  if (toolName === 'list_employees') {
    return `Matched ${data.length} employee record(s).`;
  }
  return JSON.stringify(data);
}

export function getClaudeRuntimeSettings() {
  const row = getRawIntegration('claude_ai');
  const cfg = row?.config || {};
  const apiKey = process.env.ANTHROPIC_API_KEY || cfg.apiKey || '';
  return {
    enabled: row ? Boolean(row.enabled) : true,
    model: process.env.ANTHROPIC_MODEL || cfg.model || 'claude-sonnet-4-20250514',
    apiKey,
    apiKeyConfigured: Boolean(apiKey),
    requireApiKey: process.env.MCP_REQUIRE_API_KEY === 'true' || Boolean(cfg.requireApiKey),
    allowWriteTools: cfg.allowWriteTools !== false,
    mcpApiKey: process.env.MCP_API_KEY || process.env.AI_AGENT_API_KEY || '',
  };
}

export function buildM365OpenApiSpec(baseUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'EcoRecycle HCM API for Microsoft 365 Copilot',
      version: '1.0.0',
      description: 'Connects Microsoft 365 Copilot & Declarative Agents to E-Waste HCM workforce, EHS compliance, cloud storage, and security telemetry.',
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/ai/m365/agent': {
        post: {
          operationId: 'queryEcoRecycleAgent',
          summary: 'Query EcoRecycle HCM workforce, EHS certifications, leaves, payroll, storage, or WAF posture',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    query: { type: 'string', description: 'Natural language question for the HCM agent' },
                    tool: { type: 'string', description: 'Optional explicit tool name' },
                  },
                  required: ['query'],
                },
              },
            },
          },
          responses: {
            200: {
              description: 'Structured HCM answer plus Microsoft Adaptive Card payload',
              content: {
                'application/json': {
                  schema: { type: 'object' },
                },
              },
            },
          },
        },
      },
      '/api/dashboard': {
        get: {
          operationId: 'getWorkforceDashboard',
          summary: 'Retrieve live workforce and EHS compliance KPIs',
          responses: { 200: { description: 'Dashboard summary JSON' } },
        },
      },
      '/api/certifications': {
        get: {
          operationId: 'listCertifications',
          summary: 'List R2v3, e-Stewards, OSHA HAZWOPER, and battery safety certifications',
          responses: { 200: { description: 'Certification records' } },
        },
      },
    },
  };
}

export function buildM365DeclarativeManifest(baseUrl) {
  const m365Row = getRawIntegration('m365_agent');
  const cfg = m365Row?.config || {};
  return {
    $schema: 'https://developer.microsoft.com/json-schemas/copilot/declarative-agent/v1.2/schema.json',
    version: 'v1.2',
    name: 'EcoRecycle HCM Copilot',
    description: 'E-Waste workforce, EHS safety compliance, cloud storage vault, and edge security assistant.',
    instructions: 'Use the EcoRecycle HCM API plugin to answer workforce, shift, leave, R2v3/e-Stewards certification, payroll, S3/GCS/R2 document, and WAF security questions accurately using live data.',
    conversation_starters: [
      { title: 'Compliance Check', text: 'Which EHS certifications are expired or expiring soon?' },
      { title: 'Pending Leaves', text: 'Show all pending Safety Rest and leave requests.' },
      { title: 'Security Posture', text: 'What is the status of Akamai, Cloudflare, Azure Front Door, and GCP WAF?' },
      { title: 'Storage Audit', text: 'List compliance documents across S3, GCS, and Cloudflare R2.' },
    ],
    actions: [
      {
        id: 'ecorecycleHcmApi',
        file: `${baseUrl}/api/ai/m365/openapi.json`,
      },
    ],
    entraAuth: {
      tenantId: process.env.AZURE_AD_TENANT_ID || cfg.tenantId || null,
      clientId: process.env.AZURE_AD_CLIENT_ID || cfg.clientId || null,
      audience: process.env.AZURE_AD_AUDIENCE || cfg.audience || 'api://ecorecycle-hcm-agent',
    },
  };
}
