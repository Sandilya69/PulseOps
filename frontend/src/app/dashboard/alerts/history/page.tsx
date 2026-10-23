"use client";

import { useState, useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { api } from "@/lib/axios";
import {
  Search,
  Filter,
  ChevronDown,
  Bell,
  Clock,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Loader2,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type AlertStatus = "firing" | "acknowledged" | "resolved";
type AlertSeverity = "critical" | "high" | "medium" | "low";

interface AlertHistory {
  id: string;
  ruleId: string;
  ruleName: string;
  apiName: string;
  severity: AlertSeverity;
  status: AlertStatus;
  message: string;
  triggeredAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  acknowledgedBy: string | null;
}

interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNext: boolean;
    hasPrev: boolean;
  };
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  pagination?: PaginatedResponse<T>["pagination"];
}

const severityColors: Record<AlertSeverity, string> = {
  critical: "bg-red-500/20 text-red-400 border-red-500/30",
  high: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  medium: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  low: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

const statusColors: Record<AlertStatus, string> = {
  firing: "bg-red-500/20 text-red-400 border-red-500/30",
  acknowledged: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  resolved: "bg-green-500/20 text-green-400 border-green-500/30",
};

const statusIcons = {
  firing: <Bell className="w-4 h-4" />,
  acknowledged: <Clock className="w-4 h-4" />,
  resolved: <CheckCircle className="w-4 h-4" />,
};

function formatRelative(dateStr: string | null) {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function getDuration(alert: AlertHistory) {
  if (!alert.acknowledgedAt) return null;
  const start = new Date(alert.triggeredAt).getTime();
  const end = alert.resolvedAt ? new Date(alert.resolvedAt).getTime() : new Date(alert.acknowledgedAt).getTime();
  const diffMs = end - start;
  const mins = Math.floor(diffMs / (1000 * 60));
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function AlertHistoryPage() {
  const { organization } = useAuthStore();
  const [alerts, setAlerts] = useState<AlertHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<AlertStatus | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<AlertSeverity | "all">("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const fetchAlerts = async () => {
    if (!organization?.id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        limit: "20",
        ...(statusFilter !== "all" && { status: statusFilter }),
        ...(severityFilter !== "all" && { severity: severityFilter }),
        ...(search && { search }),
      });
      const res = await api.get<ApiResponse<AlertHistory[]>>(
        `/organizations/${organization.id}/alerts?${params}`
      );
      const data = res.data?.data ?? [];
      setAlerts(Array.isArray(data) ? data : []);
      setTotal(res.data?.pagination?.total ?? 0);
    } catch (error) {
      console.error("Failed to fetch alerts:", error);
      toast.error("Failed to load alert history");
      setAlerts([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlerts();
  }, [page, statusFilter, severityFilter, search, organization?.id]);

  const handleAcknowledge = async (alertId: string) => {
    if (!organization?.id) return;
    try {
      await api.patch(`/organizations/${organization.id}/alerts/${alertId}/acknowledge`);
      toast.success("Alert acknowledged");
      fetchAlerts();
    } catch (error) {
      console.error("Failed to acknowledge alert:", error);
      toast.error("Failed to acknowledge alert");
    }
  };

  const handleResolve = async (alertId: string) => {
    if (!organization?.id) return;
    try {
      await api.patch(`/organizations/${organization.id}/alerts/${alertId}/resolve`);
      toast.success("Alert resolved");
      fetchAlerts();
    } catch (error) {
      console.error("Failed to resolve alert:", error);
      toast.error("Failed to resolve alert");
    }
  };

  const filteredAlerts = alerts.filter(alert => {
    const matchesSearch = alert.ruleName.toLowerCase().includes(search.toLowerCase()) ||
      alert.apiName.toLowerCase().includes(search.toLowerCase()) ||
      alert.message.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || alert.status === statusFilter;
    const matchesSeverity = severityFilter === "all" || alert.severity === severityFilter;
    return matchesSearch && matchesStatus && matchesSeverity;
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Alert History</h1>
        <p className="text-[#94a3b8] mt-1">View all alert events, acknowledgments, and resolutions</p>
      </div>

      <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl p-4 border border-[#334155]">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748b]" />
            <Input
              placeholder="Search alerts..."
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-10 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4]"
            />
          </div>
          <div className="flex gap-2">
            <Select value={statusFilter} onValueChange={v => { setStatusFilter(v as AlertStatus | "all"); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="firing">Firing</SelectItem>
                <SelectItem value="acknowledged">Acknowledged</SelectItem>
                <SelectItem value="resolved">Resolved</SelectItem>
              </SelectContent>
            </Select>
            <Select value={severityFilter} onValueChange={v => { setSeverityFilter(v as AlertSeverity | "all"); setPage(1); }}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All Severities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Severities</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
                <SelectItem value="high">High</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="low">Low</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl border border-[#334155] overflow-hidden">
        {loading ? (
          <div className="p-12 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-[#06b6d4] animate-spin" />
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-12 h-12 text-[#334155] mx-auto mb-4" />
            <h3 className="text-lg font-medium text-[#94a3b8] mb-2">No alerts found</h3>
            <p className="text-[#64748b]">Try adjusting your filters</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#334155] bg-[#0c0f1d]/50">
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Alert</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden md:table-cell">API</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Severity</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Status</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden lg:table-cell">Triggered</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden xl:table-cell">Acknowledged</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden xl:table-cell">Resolved</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden xl:table-cell">MTTA / MTTR</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-[#64748b] uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/50">
                  {filteredAlerts.map((alert) => (
                    <tr key={alert.id} className="hover:bg-[#334155]/30 transition-colors">
                      <td className="px-6 py-4">
                        <p className="font-medium text-white">{alert.ruleName}</p>
                        <p className="text-sm text-[#64748b] truncate max-w-xs">{alert.message}</p>
                      </td>
                      <td className="px-6 py-4 hidden md:table-cell">
                        <span className="px-2 py-0.5 text-xs bg-[#334155] rounded text-[#94a3b8]">{alert.apiName}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${severityColors[alert.severity]}`}>
                          {alert.severity.charAt(0).toUpperCase() + alert.severity.slice(1)}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusColors[alert.status]}`}>
                          {statusIcons[alert.status]} {alert.status.charAt(0).toUpperCase() + alert.status.slice(1)}
                        </span>
                      </td>
                      <td className="px-6 py-4 hidden lg:table-cell text-[#94a3b8]">
                        {formatRelative(alert.triggeredAt)}
                      </td>
                      <td className="px-6 py-4 hidden xl:table-cell">
                        {alert.acknowledgedAt ? (
                          <>
                            <span className="text-[#06b6d4]">{formatRelative(alert.acknowledgedAt)}</span>
                            <span className="text-[#64748b] ml-1">by {alert.acknowledgedBy || "Unknown"}</span>
                          </>
                        ) : (
                          <span className="text-[#64748b]">Not acknowledged</span>
                        )}
                      </td>
                      <td className="px-6 py-4 hidden xl:table-cell">
                        {alert.resolvedAt ? (
                          <span className="text-green-400">{formatRelative(alert.resolvedAt)}</span>
                        ) : (
                          <span className="text-[#64748b]">Not resolved</span>
                        )}
                      </td>
                      <td className="px-6 py-4 hidden xl:table-cell text-[#06b6d4] font-mono">
                        {getDuration(alert) || "—"}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {alert.status === "firing" && (
                            <>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleAcknowledge(alert.id)}
                                className="text-[#06b6d4] border-[#06b6d4] hover:bg-[#06b6d4]/10"
                              >
                                Acknowledge
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleResolve(alert.id)}
                                className="text-green-400 border-green-400 hover:bg-green-400/10"
                              >
                                Resolve
                              </Button>
                            </>
                          )}
                          {alert.status === "acknowledged" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleResolve(alert.id)}
                              className="text-green-400 border-green-400 hover:bg-green-400/10"
                            >
                              Resolve
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {total > 20 && (
              <div className="px-6 py-4 border-t border-[#334155] flex items-center justify-between">
                <p className="text-sm text-[#94a3b8]">
                  Showing {(page - 1) * 20 + 1} to {Math.min(page * 20, total)} of {total} alerts
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(p => p - 1)}
                    disabled={page === 1}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage(p => p + 1)}
                    disabled={page * 20 >= total}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}