"use client";

import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { api } from "@/lib/axios";
import { useAuthStore } from "@/store/authStore";
import {
  AlertCircle,
  Server,
  Ticket,
  ShieldCheck,
} from "lucide-react";

type ApiStatus = "operational" | "degraded" | "down" | "maintenance";
type IncidentSeverity = "critical" | "high" | "medium" | "low";
type DashboardApi = { id: string; name: string; status: ApiStatus; isActive: boolean; checkIntervalSeconds: number };
type DashboardCheck = { id: string; apiId?: string; responseTimeMs: number | null; isSuccess: boolean; checkedAt: string; statusCode: number | null; errorMessage: string | null };
type DashboardIncident = { id: string; title: string; severity: IncidentSeverity; status: string; triggeredAt: string; api?: { name: string } };
type TicketStatusCounts = { open: number; in_progress: number; waiting_on_user: number };
type DashboardData = { apis: DashboardApi[]; incidents: DashboardIncident[]; checks: DashboardCheck[]; activeIncidentCount: number; ticketStatusCounts: TicketStatusCounts | null };
const ACTIVE_INCIDENT_STATUSES = ["triggered", "acknowledged", "investigating"];

const Card = ({ children, className = "" }: { children: React.ReactNode, className?: string }) => (
  <div className={`bg-[#1e293b]/50 backdrop-blur-sm rounded-3xl p-6 border border-[#334155] relative overflow-hidden group hover:border-[#06b6d4]/30 transition-all duration-500 ${className}`}>
    {children}
  </div>
);

function UptimeCard({ checks }: { checks: DashboardCheck[] }) {
  const bars = checks.slice(-30);
  const successCount = checks.filter((check) => check.isSuccess).length;
  const uptime = checks.length ? (successCount / checks.length) * 100 : null;

  return (
    <Card className="flex flex-col">
      <div className="flex justify-between items-start mb-6 w-full">
        <h3 className="text-xs uppercase font-bold tracking-widest text-green-400 flex items-center gap-2 bg-green-500/10 px-3 py-1 rounded-full w-min whitespace-nowrap border border-green-500/20">
          <ShieldCheck className="w-3 h-3" /> UPTIME
        </h3>
        <div className="text-[10px] font-bold text-green-400 border border-green-500/30 px-2 py-0.5 rounded-full bg-green-500/10">Global</div>
      </div>

      <div className="flex-1 flex items-end justify-between gap-[2px] h-32 relative z-0 mt-4 opacity-80">
        {bars.map((check) => (
          <motion.div
            key={check.id}
            title={`${check.isSuccess ? "Successful" : "Failed"} check · ${new Date(check.checkedAt).toLocaleString()}`}
            initial={{ height: "0%" }}
            animate={{ height: check.isSuccess ? "100%" : "25%" }}
            transition={{ type: "spring", stiffness: 100, damping: 20 }}
            className={`w-full rounded-t-sm ${check.isSuccess ? 'bg-green-500' : 'bg-red-500'}`}
          />
        ))}
        <div className="absolute bottom-0 left-[90%] w-[10%] h-full bg-gradient-to-t from-green-500/20 to-transparent blur-xl pointer-events-none" />
      </div>

      <div className="mt-4 flex items-end justify-between">
            <div className="text-5xl font-black tracking-tighter">{uptime === null ? "—" : uptime.toFixed(1)}<span className="text-2xl text-[#64748b] font-medium ml-1">{uptime === null ? "" : "%"}</span></div>
        <div className="text-xs font-semibold text-[#64748b] pb-1">API UPTIME</div>
      </div>
    </Card>
  );
}

function ActiveApisCard({ apis }: { apis: DashboardApi[] }) {
  const activeApis = apis.filter((item) => item.isActive);
  const operational = activeApis.filter((item) => item.status === "operational").length;

  return (
    <Card className="flex flex-col relative bg-gradient-to-b from-blue-500/10 to-transparent">
      <h3 className="text-xs uppercase font-bold tracking-widest text-blue-400 flex items-center gap-2 bg-blue-500/10 px-3 py-1 rounded-full w-min whitespace-nowrap border border-blue-500/20 absolute top-6 z-10 left-6">
        <Server className="w-3 h-3" /> APIS
      </h3>

      <div className="flex-1 flex items-center justify-center relative min-h-[140px] mt-6">
        {[3, 2, 1].map((layer) => (
          <div key={layer} className="absolute rounded-full border border-blue-500/30" style={{ width: layer * 40, height: layer * 40 }} />
        ))}
        {[30, 60, 90, 120].map((size, i) => (
          <div
            key={`static-${i}`}
            className="absolute rounded-full border border-[#334155]/60"
            style={{ width: size, height: size }}
          />
        ))}
        <div className="absolute w-8 h-8 bg-blue-500/20 rounded-full flex items-center justify-center">
          <div className="w-4 h-4 bg-blue-500 rounded-full shadow-[0_0_15px_rgba(6,182,212,0.5)]" />
        </div>
      </div>

      <div className="mt-auto flex items-end justify-between relative z-10">
        <div className="text-5xl font-black tracking-tighter">{operational}<span className="text-3xl text-[#64748b] font-bold mx-2">/</span>{activeApis.length}</div>
        <div className="text-xs font-semibold text-[#64748b] pb-1">APIS OPERATIONAL</div>
      </div>
    </Card>
  );
}

function OpenTicketsCard({ counts }: { counts: TicketStatusCounts | null }) {
  const count = counts ? counts.open + counts.in_progress + counts.waiting_on_user : null;
  const nodes = [
    { x: 0, y: 50, value: count, color: "#6366f1", label: "Open tickets" },
    { x: 60, y: 20, value: counts?.in_progress ?? null, color: "#a1a1aa", label: "In progress" },
    { x: 60, y: 80, value: counts?.waiting_on_user ?? null, color: "#6366f1", label: "Waiting on user" },
    { x: 100, y: 70, value: counts?.open ?? null, color: "#6366f1", label: "Open" },
    { x: 100, y: 90, value: count, color: "#6366f1", label: "Total unresolved" },
  ];
  return (
    <Card className="flex flex-col bg-gradient-to-br from-indigo-500/10 to-transparent">
      <div className="flex justify-between items-start mb-2">
        <h3 className="text-xs uppercase font-bold tracking-widest text-indigo-400 flex items-center gap-2 bg-indigo-500/10 px-3 py-1 rounded-full w-min whitespace-nowrap border border-indigo-500/20">
          <Ticket className="w-3 h-3" /> TICKETS
        </h3>
      </div>

      <div className="flex-1 relative flex items-center h-32 ml-4">
         <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox="0 0 100 100">
           <path d="M 0,50 C 30,50 30,20 60,20" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>
           <path d="M 0,50 C 30,50 30,80 60,80" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>

           <path d="M 60,20 C 80,20 80,10 100,10" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>
           <path d="M 60,20 C 80,20 80,30 100,30" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>

           <path d="M 60,80 C 80,80 80,70 100,70" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>
           <path d="M 60,80 C 80,80 80,90 100,90" fill="none" stroke="#334155" strokeWidth="1.5" strokeDasharray="3 3"/>

           {nodes.map((node) => (
             <motion.circle
                key={node.label}
                cx={node.x} cy={node.y} r={node.value == null ? 2 : Math.min(6, 2 + node.value)} fill={node.color}
                aria-label={`${node.label}: ${node.value ?? "loading"}`}
             />
           ))}
         </svg>
      </div>

      <div className="mt-4 flex items-end justify-between">
        <div className="text-5xl font-black tracking-tighter">{count ?? "—"}</div>
        <div className="text-xs font-semibold text-[#64748b] pb-1">OPEN TICKETS</div>
      </div>
    </Card>
  );
}

function ActiveIncidentsCard({ incidents, count }: { incidents: DashboardIncident[]; count: number }) {
  const activeIncidents = incidents.filter((incident) => ACTIVE_INCIDENT_STATUSES.includes(incident.status));
  const points = activeIncidents.map((incident, index) => {
    const angle = (index / Math.max(activeIncidents.length, 1)) * Math.PI * 2;
    const radius = 12 + (index % 4) * 8;
    return { id: incident.id, x: 50 + Math.cos(angle) * radius, y: 50 + Math.sin(angle) * radius, severity: incident.severity };
  });

  return (
    <Card className="flex flex-col bg-gradient-to-b from-[#ff4b1f]/10 to-transparent">
      <div className="flex justify-between items-start mb-2">
        <h3 className="text-xs uppercase font-bold tracking-widest text-[#ff4b1f] flex items-center gap-2 bg-[#ff4b1f]/10 px-3 py-1 rounded-full w-min whitespace-nowrap border border-[#ff4b1f]/20">
          <AlertCircle className="w-3 h-3" /> INCIDENTS
        </h3>
      </div>

      <div className="flex-1 relative flex items-center justify-center mt-2 h-32">
        <div className="w-32 h-32 rounded-full border border-[#334155] relative overflow-hidden bg-[#1e293b]/50 shadow-inner">
          <div className="absolute inset-x-0 h-px bg-[#334155] top-1/2" />
          <div className="absolute inset-y-0 w-px bg-[#334155] left-1/2" />
          {points.map((p) => (
             <motion.div
               key={p.id}
               initial={false}
               animate={{
                 backgroundColor: p.severity === 'critical' || p.severity === 'high' ? '#ff4b1f' : '#d6a36b',
                 scale: 1.5
               }}
               className="absolute rounded-full w-1.5 h-1.5 -ml-[3px] -mt-[3px]"
               style={{ left: `${p.x}%`, top: `${p.y}%` }}
               transition={{ duration: 0.5 }}
             />
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-end justify-between">
        <div className="text-5xl font-black tracking-tighter">{count}</div>
        <div className="text-xs font-semibold text-[#64748b] pb-1 flex flex-col items-end">
          <span>ACTIVE</span>
          <span>INCIDENTS</span>
        </div>
      </div>
    </Card>
  );
}

function GlobalLatencyCard({ checks }: { checks: DashboardCheck[] }) {
  const dataList = checks.slice(-120);
  const maxLatency = Math.max(1, ...dataList.map((check) => check.responseTimeMs ?? 0));

  return (
    <Card className="h-full flex flex-col border-[#334155]">
      <div className="flex justify-between items-start mb-8">
        <div>
          <h2 className="text-xs text-[#94a3b8] font-bold uppercase tracking-widest mb-1">Global Performance</h2>
          <h1 className="text-3xl font-extrabold text-white tracking-tight flex items-baseline gap-2">
            Recorded <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#06b6d4] to-[#ff4b1f]">latency.</span>
          </h1>
        </div>
        <div className="flex gap-4 text-[10px] font-bold text-[#64748b] uppercase tracking-widest">
          <div>Recorded latency (ms)</div>
          <div>Recent checks</div>
        </div>
      </div>

      <div className="flex-1 relative flex items-end gap-[3px] mt-4 z-10 w-full min-h-[160px]">
        <div className="absolute top-[20%] w-full flex items-center z-0">
          <div className="w-full h-px border-t border-dashed border-[#ff4b1f]/30" />
          <span className="text-[9px] text-[#ff4b1f] ml-2">{Math.round(maxLatency)}ms</span>
        </div>
        <div className="absolute top-[50%] w-full h-px border-t border-dashed border-[#334155] z-0" />
        <div className="absolute top-[80%] w-full h-px border-t border-dashed border-[#334155] z-0" />

        {dataList.map((check) => {
          const val = check.responseTimeMs ?? 0;
          const color = check.isSuccess ? (val > maxLatency * 0.8 ? 'bg-[#ff4b1f]' : 'bg-[#06b6d4]') : 'bg-[#ff4b1f]';
          return (
            <motion.div
              key={check.id}
              title={`${val} ms · ${check.isSuccess ? 'success' : 'failed'} · ${new Date(check.checkedAt).toLocaleString()}`}
              style={{ height: `${Math.max(3, (val / maxLatency) * 100)}%` }}
              className={`w-full rounded-t-sm z-10 opacity-90 ${color}`}
            />
          );
        })}
      </div>

      <div className="mt-4 pt-4 border-t border-[#334155] flex justify-between text-[10px] font-bold text-[#64748b] uppercase tracking-widest">
        <div>{dataList.length ? new Date(dataList[0].checkedAt).toLocaleTimeString() : "No check history"}</div>
        <div>{dataList.length} checks shown</div>
        <div>{dataList.length ? new Date(dataList[dataList.length - 1].checkedAt).toLocaleTimeString() : "Waiting for checks"}</div>
      </div>
    </Card>
  );
}

function AlertDistributionCard({ incidents }: { incidents: DashboardIncident[] }) {
  const activeIncidents = incidents.filter((incident) => ACTIVE_INCIDENT_STATUSES.includes(incident.status));
  const dots = activeIncidents.map((incident, index) => {
    const angle = Math.PI * (0.08 + ((index * 0.61803398875) % 0.84));
    const radius = incident.severity === "critical" ? 18 : incident.severity === "high" ? 30 : incident.severity === "medium" ? 40 : 48;
    return { id: incident.id, x: 50 + radius * Math.cos(angle), y: 100 - radius * Math.sin(angle), severity: incident.severity };
  });

  return (
    <Card className="h-full flex flex-col border-[#334155]">
       <div className="mb-8">
          <h2 className="text-xs text-[#94a3b8] font-bold uppercase tracking-widest mb-1">Alert Matrix</h2>
          <h1 className="text-xl font-bold text-white">Incident Distribution</h1>
       </div>

       <div className="flex-1 relative w-full flex items-end justify-center overflow-hidden min-h-[160px]">
          <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet">
            <path d="M 30,100 A 20 20 0 0 1 70,100" fill="none" stroke="#334155" strokeWidth="0.5" strokeDasharray="1 2" />
            <path d="M 15,100 A 35 35 0 0 1 85,100" fill="none" stroke="#334155" strokeWidth="0.5" strokeDasharray="1 2" />
            <path d="M 0,100 A 50 50 0 0 1 100,100" fill="none" stroke="#334155" strokeWidth="0.5" strokeDasharray="1 2" />

            {dots.map((dot) => (
                 <circle
                   key={dot.id}
                   cx={dot.x}
                   cy={dot.y}
                   r={dot.severity === "critical" || dot.severity === "high" ? 1.8 : 1.3}
                   fill={dot.severity === "critical" ? '#8f2334' : dot.severity === "high" ? '#ff4b1f' : dot.severity === "medium" ? '#d6a36b' : '#8b9b8d'}
                   className="transition-all duration-300"
                 />
            ))}

            <circle cx="50" cy="100" r="4" fill="#0c0f1d" />
            <circle cx="50" cy="100" r="8" fill="none" stroke="#334155" strokeWidth="0.5" />
          </svg>
       </div>

       <div className="mt-4 pt-4 border-t border-[#334155] flex justify-between text-[10px] font-bold text-[#64748b] uppercase tracking-widest">
        <div>{activeIncidents.length} active incidents</div>
        <div>Severity distribution</div>
      </div>
    </Card>
  );
}

function ResponseTimeCurveCard({ checks }: { checks: DashboardCheck[] }) {
  const latencyChecks = checks.filter((check) => check.responseTimeMs != null).slice(-6);
  const values = latencyChecks.map((check) => check.responseTimeMs as number);
  const maximum = Math.max(1, ...values);
  const points = values.map((value, index) => ({ x: values.length < 2 ? 50 : (index / (values.length - 1)) * 100, y: 90 - (value / maximum) * 65 }));
  const pathD = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x},${point.y}`).join(" ");
  const average = values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

  return (
    <Card className="h-full flex flex-col">
       <div className="flex justify-between items-start mb-6">
         <div className="bg-[#1e293b] border border-[#334155] shadow-sm px-3 py-1.5 rounded-md text-xs font-bold text-[#06b6d4] flex items-center gap-2">
           Recent Response Checks <div className="w-2 h-2 rounded-full bg-[#06b6d4]"/>
         </div>
         <div className="text-right">
           <div className="text-[10px] font-bold text-[#64748b] uppercase tracking-widest mb-1">Today</div>
           <div className="text-xl font-black text-white">{average ?? "—"}<span className="text-[#64748b] font-medium text-sm ml-1">{average == null ? "" : "ms"}</span></div>
         </div>
       </div>

       <div className="flex-1 w-full relative min-h-[120px]">
          <div className="absolute inset-0 z-0" style={{ backgroundImage: 'linear-gradient(to right, #334155 1px, transparent 1px), linear-gradient(to bottom, #334155 1px, transparent 1px)', backgroundSize: '10% 25%' }} />

          <svg className="w-full h-full relative z-10 overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
             {points.length > 0 && <path d={`${pathD} L 100,100 L 0,100 Z`} fill="url(#fillGrad2)" opacity="0.3" />}
             <defs>
               <linearGradient id="fillGrad2" x1="0%" y1="0%" x2="0%" y2="100%">
                 <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                 <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
               </linearGradient>
             </defs>

             {points.length > 0 && <path
               d={pathD}
               fill="none"
               stroke="#3b82f6"
               strokeWidth="3"
             />}

             {points.map((p) => (
               <circle
                 key={`${p.x}-${p.y}`}
                 cx={p.x} cy={p.y} r={2} fill="#0c0f1d" stroke="#3b82f6" strokeWidth="1.5"
               />
             ))}

             <line x1="80" y1="0" x2="80" y2="100" stroke="#334155" strokeWidth="0.5" strokeDasharray="2 2" />
             <line x1="0" y1="30" x2="100" y2="30" stroke="#334155" strokeWidth="0.5" strokeDasharray="2 2" />
          </svg>

          <div className="absolute top-[20%] left-0">
             <div className="text-3xl font-black text-white font-mono tracking-tighter">{latencyChecks.length} <span className="text-xs text-[#64748b] font-sans tracking-widest ml-1">CHECKS</span></div>
          </div>
       </div>
    </Card>
  );
}

function LivePingTimelineCard({ apis, checks }: { apis: DashboardApi[]; checks: DashboardCheck[] }) {
  const rows = apis.filter((item) => item.isActive).slice(0, 3).map((item) => ({
    api: item,
    check: [...checks].reverse().find((check) => check.apiId === item.id),
  }));

  return (
    <Card className="h-full flex flex-col font-mono relative overflow-hidden bg-[#1e293b]/50">
       <div className="absolute top-0 right-0 p-6 flex items-center gap-2">
         <div className="border border-green-500/30 text-green-400 px-3 py-1 text-xs rounded-full bg-green-500/10 uppercase shadow-inner flex items-center gap-2">
           Refreshes every <span className="font-bold">20s</span>
         </div>
       </div>

       <div className="flex items-center gap-2 mb-8 z-10 relative">
          <h2 className="text-sm font-bold text-white tracking-wider">RECENT HEALTH CHECKS</h2>
          <div className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
       </div>

       <div className="flex-1 w-full border border-[#334155] rounded-lg p-6 flex flex-col gap-5 relative bg-[linear-gradient(45deg,#1e293b_25%,transparent_25%,transparent_50%,#1e293b_50%,#1e293b_75%,transparent_75%,transparent)]" style={{ backgroundSize: '20px 20px' }}>

           <div className="flex justify-between text-[10px] text-[#64748b] border-b border-[#334155] pb-2 mb-2 bg-[#1e293b]/80 backdrop-blur -mt-2">
             <span>0ms</span>
             <span>100ms</span>
             <span>200ms</span>
             <span>300ms</span>
             <span>400ms</span>
           </div>

           {rows.length ? rows.map(({ api: item, check }) => {
             const responseTime = check?.responseTimeMs ?? 0;
             const width = Math.max(4, Math.min(100, (responseTime / 400) * 100));
             const success = check?.isSuccess ?? item.status === "operational";
             return <div key={item.id} className="flex items-center gap-4 relative z-10 bg-[#1e293b]/60 py-1">
               <div className="w-24 text-xs text-[#94a3b8] font-sans truncate" title={item.name}>{item.name}</div>
               <div className="flex-1 bg-[#1e293b] border border-[#334155] rounded-sm h-6 flex items-center overflow-hidden">
                 <div className={`h-full flex items-center px-2 text-[10px] ${success ? "bg-green-500/20 border-green-500/30 text-green-400" : "bg-red-500/20 border-red-500/30 text-red-300"}`} style={{ width: `${width}%` }}>
                   {check ? `${responseTime} ms` : "No check data"}
                 </div>
                 <span className="ml-auto px-2 text-[10px] text-[#94a3b8]">{check ? (check.statusCode ?? check.errorMessage ?? (success ? "Success" : "Failed")) : item.status}</span>
               </div>
             </div>;
           }) : <div className="py-6 text-center text-xs text-[#94a3b8]">No active APIs to display.</div>}

       </div>
    </Card>
  );
}

export default function DashboardPage() {
  const { organization } = useAuthStore();
  const [dashboardData, setDashboardData] = useState<DashboardData>({ apis: [], incidents: [], checks: [], activeIncidentCount: 0, ticketStatusCounts: null });
  const [loaded, setLoaded] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const refreshDashboard = useCallback(async () => {
    if (!organization?.id) return;
    try {
      const orgId = organization.id;
      const [apiResponse, incidentResponse, ticketCounts, incidentCounts] = await Promise.all([
        api.get<{ data: DashboardApi[] }>(`/organizations/${orgId}/apis?page=1&limit=100`),
        api.get<{ data: DashboardIncident[] | { incidents: DashboardIncident[] } }>(`/organizations/${orgId}/incidents?page=1&limit=100`),
        Promise.all(["open", "in_progress", "waiting_on_user"].map((status) => api.get<{ total?: number }>(`/organizations/${orgId}/tickets?page=1&limit=1&status=${status}`).catch(() => null))),
        Promise.all(ACTIVE_INCIDENT_STATUSES.map((status) => api.get<{ pagination?: { total?: number } }>(`/organizations/${orgId}/incidents?page=1&limit=1&status=${status}`).catch(() => null))),
      ]);
      const apis = Array.isArray(apiResponse.data?.data) ? apiResponse.data.data : [];
      const incidentPayload = incidentResponse.data?.data;
      const incidents = Array.isArray(incidentPayload) ? incidentPayload : Array.isArray(incidentPayload?.incidents) ? incidentPayload.incidents : [];
      const checkResponses = await Promise.all(apis.filter((item) => item.isActive).slice(0, 20).map((item) =>
        api.get<{ data: DashboardCheck[] }>(`/organizations/${orgId}/apis/${item.id}/checks?page=1&limit=30`).catch(() => null)
      ));
      const checks = checkResponses.flatMap((response) => Array.isArray(response?.data?.data) ? response.data.data : [])
        .sort((a, b) => new Date(a.checkedAt).getTime() - new Date(b.checkedAt).getTime());
      const ticketStatusCounts = ticketCounts.every((response) => response?.data?.total != null)
        ? { open: ticketCounts[0]?.data?.total ?? 0, in_progress: ticketCounts[1]?.data?.total ?? 0, waiting_on_user: ticketCounts[2]?.data?.total ?? 0 }
        : null;
      const incidentTotal = incidentCounts.every((response) => response?.data?.pagination?.total != null)
        ? incidentCounts.reduce((sum, response) => sum + (response?.data.pagination?.total ?? 0), 0)
        : incidents.filter((incident) => ACTIVE_INCIDENT_STATUSES.includes(incident.status)).length;
      setDashboardData({ apis, incidents, checks, activeIncidentCount: incidentTotal, ticketStatusCounts });
      setRefreshFailed(false);
    } catch (error) {
      console.error("Failed to refresh dashboard data:", error);
      setRefreshFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [organization?.id]);

  useEffect(() => {
    void refreshDashboard();
    const interval = window.setInterval(() => void refreshDashboard(), 20_000);
    return () => window.clearInterval(interval);
  }, [refreshDashboard]);

  const activeApis = dashboardData.apis.filter((item) => item.isActive);
  const allOperational = loaded && activeApis.length > 0 && activeApis.every((item) => item.status === "operational") && dashboardData.activeIncidentCount === 0;

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-[#94a3b8] mt-1">Real-time overview of your infrastructure health</p>
        </div>
        <div className="flex items-center gap-2 bg-[#1e293b]/50 px-3 py-1.5 rounded-full border border-[#334155]">
          <div className={`w-2 h-2 rounded-full ${allOperational ? "bg-green-500" : refreshFailed ? "bg-amber-500" : "bg-red-500"}`} />
          <span className={`text-xs font-semibold ${allOperational ? "text-green-400" : "text-amber-400"}`}>{!loaded ? "LOADING LIVE DATA" : refreshFailed ? "DATA REFRESH FAILED" : allOperational ? "ALL SYSTEMS OPERATIONAL" : "ATTENTION REQUIRED"}</span>
        </div>
      </div>

      {/* Top Row: 4 Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <UptimeCard checks={dashboardData.checks} />
        <ActiveApisCard apis={dashboardData.apis} />
        <OpenTicketsCard counts={dashboardData.ticketStatusCounts} />
        <ActiveIncidentsCard incidents={dashboardData.incidents} count={dashboardData.activeIncidentCount} />
      </div>

      {/* Middle Row: Wide Data Topography */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <GlobalLatencyCard checks={dashboardData.checks} />
        </div>
        <div className="lg:col-span-1">
          <AlertDistributionCard incidents={dashboardData.incidents} />
        </div>
      </div>

      {/* Bottom Row: Validation Curve & Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-1">
          <ResponseTimeCurveCard checks={dashboardData.checks} />
        </div>
        <div className="lg:col-span-2">
          <LivePingTimelineCard apis={dashboardData.apis} checks={dashboardData.checks} />
        </div>
      </div>
    </div>
  );
}
