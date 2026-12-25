"use client";

import { useState, useEffect } from "react";
import { useAuthStore } from "@/store/authStore";
import { isAxiosError } from "axios";
import { api } from "@/lib/axios";
import {
  Plus,
  Search,
  Filter,
  ChevronDown,
  MoreVertical,
  Edit,
  Trash2,
  Bell,
  BellOff,
  Copy,
  Clock,
  AlertTriangle,
  Hash,
  X,
  Loader2,
  Save,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type TriggerType = "downtime" | "latency" | "error_rate" | "status_code";

interface MonitoredApi {
  id: string;
  name: string;
  endpointUrl: string;
  method: string;
  status: string;
  isActive: boolean;
}

interface AlertRule {
  id: string;
  apiId: string;
  triggerType: TriggerType;
  condition: Record<string, unknown>;
  isActive: boolean;
  createdAt: string;
  api?: {
    id: string;
    name: string;
  };
  _count?: {
    alerts: number;
  };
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

const severityColors = {
  critical: "bg-red-500/20 text-red-400 border-red-500/30",
  high: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  medium: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
  low: "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

const typeIcons = {
  downtime: <Bell className="w-4 h-4" />,
  latency: <Clock className="w-4 h-4" />,
  error_rate: <AlertTriangle className="w-4 h-4" />,
  status_code: <Hash className="w-4 h-4" />,
};

const typeLabels = {
  downtime: "Downtime",
  latency: "Latency",
  error_rate: "Error Rate",
  status_code: "Status Code",
};

const conditionTemplates: Record<TriggerType, string> = {
  downtime: JSON.stringify({ threshold: 2, durationMinutes: 2 }, null, 2),
  latency: JSON.stringify({ thresholdMs: 500, durationMinutes: 5, percentile: 95 }, null, 2),
  error_rate: JSON.stringify({ thresholdPercent: 5, durationMinutes: 10 }, null, 2),
  status_code: JSON.stringify({ statusCodes: [500, 502, 503, 504], durationMinutes: 1 }, null, 2),
};

function formatDate(dateStr: string | null) {
  if (!dateStr) return "Never";
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString();
}

function formatCondition(triggerType: TriggerType, condition: Record<string, unknown>): string {
  try {
    switch (triggerType) {
      case "downtime":
        return `Fails ${condition.threshold} times in ${condition.durationMinutes} min`;
      case "latency":
        return `P${condition.percentile || 95} > ${condition.thresholdMs}ms for ${condition.durationMinutes} min`;
      case "error_rate":
        return `Error rate > ${condition.thresholdPercent}% for ${condition.durationMinutes} min`;
      case "status_code":
        return `${(condition.statusCodes as number[])?.join(", ") || "5xx"} for ${condition.durationMinutes} min`;
    }
  } catch {
    return JSON.stringify(condition);
  }
}

export default function AlertRulesPage() {
  const { organization } = useAuthStore();
  const [apis, setApis] = useState<MonitoredApi[]>([]);
  const [selectedApiId, setSelectedApiId] = useState<string>("");
  const [rules, setRules] = useState<AlertRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [apisLoading, setApisLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [activeFilter, setActiveFilter] = useState<string>("all");
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRule | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    triggerType: "downtime" as TriggerType,
    condition: conditionTemplates.downtime,
    isActive: true,
  });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchApis();
  }, [organization?.id]);

  useEffect(() => {
    if (selectedApiId) {
      fetchRules();
    } else {
      setRules([]);
    }
  }, [selectedApiId, organization?.id]);

  const fetchApis = async () => {
    if (!organization?.id) return;
    setApisLoading(true);
    try {
      const res = await api.get<ApiResponse<MonitoredApi[]>>(
        `/organizations/${organization.id}/apis?limit=100`
      );
      const data = res.data?.data ?? [];
      setApis(data);
      if (data.length > 0 && !selectedApiId) {
        setSelectedApiId(data[0].id);
      }
    } catch (error) {
      console.error("Failed to fetch APIs:", error);
      toast.error("Failed to load APIs");
    } finally {
      setApisLoading(false);
    }
  };

  const fetchRules = async () => {
    if (!organization?.id || !selectedApiId) return;
    setLoading(true);
    try {
      const res = await api.get<ApiResponse<AlertRule[]>>(
        `/organizations/${organization.id}/apis/${selectedApiId}/alert-rules?limit=100`
      );
      setRules(res.data?.data ?? []);
    } catch (error) {
      console.error("Failed to fetch alert rules:", error);
      toast.error("Failed to load alert rules");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!organization?.id || !selectedApiId) return;
    if (!formData.name.trim()) {
      toast.error("Rule name is required");
      return;
    }
    let condition: Record<string, unknown>;
    try {
      condition = JSON.parse(formData.condition);
    } catch {
      toast.error("Invalid JSON in condition");
      return;
    }

    setSubmitting(true);
    try {
      const url = editingRule
        ? `/organizations/${organization.id}/alert-rules/${editingRule.id}`
        : `/organizations/${organization.id}/apis/${selectedApiId}/alert-rules`;

      const body = {
        triggerType: formData.triggerType,
        condition,
        isActive: formData.isActive,
      };

      if (editingRule) {
        await api.patch<ApiResponse<AlertRule>>(url, body);
      } else {
        await api.post<ApiResponse<AlertRule>>(url, body);
      }

      toast.success(editingRule ? "Alert rule updated" : "Alert rule created");
      setShowCreateModal(false);
      setEditingRule(null);
      resetForm();
      fetchRules();
    } catch (error) {
      console.error("Failed to save alert rule:", error);
      toast.error((isAxiosError(error) && error.response?.data?.message) || "Failed to save alert rule");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (ruleId: string) => {
    if (!organization?.id) return;
    if (!confirm("Delete this alert rule?")) return;
    try {
      await api.delete(`/organizations/${organization.id}/alert-rules/${ruleId}`);
      toast.success("Alert rule deleted");
      fetchRules();
    } catch (error) {
      console.error("Failed to delete alert rule:", error);
      toast.error("Failed to delete alert rule");
    }
  };

  const handleToggleActive = async (rule: AlertRule) => {
    if (!organization?.id) return;
    try {
      await api.patch<ApiResponse<AlertRule>>(
        `/organizations/${organization.id}/alert-rules/${rule.id}`,
        { isActive: !rule.isActive }
      );
      fetchRules();
    } catch (error) {
      console.error("Failed to toggle alert rule:", error);
      toast.error("Failed to update alert rule");
    }
  };

  const handleEdit = (rule: AlertRule) => {
    setEditingRule(rule);
    setFormData({
      name: rule.api?.name || "",
      triggerType: rule.triggerType,
      condition: JSON.stringify(rule.condition, null, 2),
      isActive: rule.isActive,
    });
    setShowCreateModal(true);
  };

  const handleDuplicate = async (rule: AlertRule) => {
    if (!organization?.id || !selectedApiId) return;
    try {
      await api.post<ApiResponse<AlertRule>>(
        `/organizations/${organization.id}/apis/${selectedApiId}/alert-rules`,
        {
          triggerType: rule.triggerType,
          condition: rule.condition,
          isActive: false,
        }
      );
      toast.success("Alert rule duplicated");
      fetchRules();
    } catch (error) {
      console.error("Failed to duplicate alert rule:", error);
      toast.error("Failed to duplicate alert rule");
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      triggerType: "downtime",
      condition: conditionTemplates.downtime,
      isActive: true,
    });
  };

  const handleTriggerTypeChange = (type: TriggerType) => {
    setFormData(prev => ({ ...prev, triggerType: type, condition: conditionTemplates[type] }));
  };

  const filteredRules = rules.filter(rule => {
    const matchesSearch = rule.api?.name.toLowerCase().includes(search.toLowerCase()) ||
      formatCondition(rule.triggerType, rule.condition).toLowerCase().includes(search.toLowerCase());
    const matchesType = typeFilter === "all" || rule.triggerType === typeFilter;
    const matchesActive = activeFilter === "all" ||
      (activeFilter === "active" && rule.isActive) ||
      (activeFilter === "inactive" && !rule.isActive);
    return matchesSearch && matchesType && matchesActive;
  });

  if (apisLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-[#06b6d4] animate-spin" />
        </div>
      </div>
    );
  }

  if (apis.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Alert Rules</h1>
            <p className="text-[#94a3b8] mt-1">Configure alert conditions and notification routing</p>
          </div>
        </div>
        <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl border border-[#334155] p-12 text-center">
          <Bell className="w-12 h-12 text-[#334155] mx-auto mb-4" />
          <h3 className="text-lg font-medium text-[#94a3b8] mb-2">No monitored APIs found</h3>
          <p className="text-[#64748b] mb-6">Add an API to monitor first, then create alert rules for it.</p>
          <Button asChild>
            <a href="/dashboard/apis">
              <Plus className="w-4 h-4 mr-2" />
              Add Monitored API
            </a>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Alert Rules</h1>
          <p className="text-[#94a3b8] mt-1">Configure alert conditions and notification routing</p>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Select value={selectedApiId} onValueChange={setSelectedApiId}>
            <SelectTrigger className="w-full sm:w-64">
              <SelectValue placeholder="Select API to manage rules" />
            </SelectTrigger>
            <SelectContent>
              {apis.map(api => (
                <SelectItem key={api.id} value={api.id}>
                  {api.name} ({api.method} {api.endpointUrl})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            onClick={() => { resetForm(); setEditingRule(null); setShowCreateModal(true); }}
            disabled={!selectedApiId}
            className="bg-gradient-to-r from-[#ff4b1f] to-[#06b6d4] hover:shadow-[0_0_20px_rgba(255,75,31,0.4)]"
          >
            <Plus className="w-4 h-4 mr-2" />
            Create Rule
          </Button>
        </div>
      </div>

      <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl p-4 border border-[#334155]">
        <div className="flex flex-col sm:flex-row gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#64748b]" />
            <Input
              placeholder="Search rules..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-10 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4]"
            />
          </div>
          <div className="flex gap-2">
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="downtime">Downtime</SelectItem>
                <SelectItem value="latency">Latency</SelectItem>
                <SelectItem value="error_rate">Error Rate</SelectItem>
                <SelectItem value="status_code">Status Code</SelectItem>
              </SelectContent>
            </Select>
            <Select value={activeFilter} onValueChange={setActiveFilter}>
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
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
        ) : filteredRules.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-12 h-12 text-[#334155] mx-auto mb-4" />
            <h3 className="text-lg font-medium text-[#94a3b8] mb-2">No alert rules found</h3>
            <p className="text-[#64748b] mb-6">Create your first alert rule for this API</p>
            <Button
              onClick={() => { resetForm(); setEditingRule(null); setShowCreateModal(true); }}
              className="bg-gradient-to-r from-[#ff4b1f] to-[#06b6d4] hover:shadow-[0_0_20px_rgba(255,75,31,0.4)]"
            >
              <Plus className="w-4 h-4 mr-2" />
              Create Rule
            </Button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-[#334155] bg-[#0c0f1d]/50">
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Rule</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden md:table-cell">Type</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">API</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden lg:table-cell">Condition</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden xl:table-cell">Alerts</th>
                    <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Status</th>
                    <th className="px-6 py-4 text-right text-xs font-semibold text-[#64748b] uppercase tracking-wider">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#334155]/50">
                  {filteredRules.map((rule) => (
                    <tr key={rule.id} className="hover:bg-[#334155]/30 transition-colors">
                      <td className="px-6 py-4">
                        <div>
                          <p className="font-medium text-white">{formData.name || rule.triggerType}</p>
                          <p className="text-sm text-[#64748b] truncate max-w-xs">{formatCondition(rule.triggerType, rule.condition)}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4 hidden md:table-cell">
                        <span className="flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#334155] text-[#94a3b8]">
                          {typeIcons[rule.triggerType]} {typeLabels[rule.triggerType]}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-[#94a3b8]">{rule.api?.name || "Unknown"}</span>
                      </td>
                      <td className="px-6 py-4 hidden lg:table-cell text-sm text-[#64748b] font-mono max-w-xs truncate">
                        {JSON.stringify(rule.condition)}
                      </td>
                      <td className="px-6 py-4 hidden xl:table-cell text-[#64748b]">
                        {rule._count?.alerts || 0}
                      </td>
                      <td className="px-6 py-4">
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rule.isActive}
                            onChange={() => handleToggleActive(rule)}
                            className="sr-only peer"
                          />
                          <div className="w-11 h-6 bg-gray-600 peer-focus:ring-2 peer-focus:ring-[#06b6d4] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#06b6d4]"></div>
                        </label>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="relative">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setActiveDropdown(activeDropdown === rule.id ? null : rule.id)}
                            className="text-[#64748b] hover:text-white hover:bg-[#334155]"
                          >
                            <MoreVertical className="w-5 h-5" />
                          </Button>
                          <AnimatePresence>
                            {activeDropdown === rule.id && (
                              <motion.div
                                initial={{ opacity: 0, y: -10 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -10 }}
                                className="absolute right-0 top-full mt-1 w-48 bg-[#1e293b] border border-[#334155] rounded-xl shadow-lg py-1 z-50"
                              >
                                <Button
                                  variant="ghost"
                                  className="w-full justify-start px-4 py-2 text-left text-sm text-white hover:bg-[#334155] flex items-center gap-2"
                                  onClick={() => { handleEdit(rule); setActiveDropdown(null); }}
                                >
                                  <Edit className="w-4 h-4" /> Edit Rule
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="w-full justify-start px-4 py-2 text-left text-sm text-white hover:bg-[#334155] flex items-center gap-2"
                                  onClick={() => { handleDuplicate(rule); setActiveDropdown(null); }}
                                >
                                  <Copy className="w-4 h-4" /> Duplicate
                                </Button>
                                <Button
                                  variant="ghost"
                                  className="w-full justify-start px-4 py-2 text-left text-sm text-white hover:bg-[#334155] flex items-center gap-2"
                                  onClick={() => { handleToggleActive(rule); setActiveDropdown(null); }}
                                >
                                  {rule.isActive ? (
                                    <>
                                      <BellOff className="w-4 h-4" /> Disable
                                    </>
                                  ) : (
                                    <>
                                      <Bell className="w-4 h-4" /> Enable
                                    </>
                                  )}
                                </Button>
                                <hr className="my-1 border-[#334155]" />
                                <Button
                                  variant="ghost"
                                  className="w-full justify-start px-4 py-2 text-left text-sm text-red-400 hover:bg-[#334155] flex items-center gap-2"
                                  onClick={() => { handleDelete(rule.id); setActiveDropdown(null); }}
                                >
                                  <Trash2 className="w-4 h-4" /> Delete
                                </Button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => { setShowCreateModal(false); setEditingRule(null); resetForm(); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#1e293b] border border-[#334155] rounded-2xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold">{editingRule ? "Edit Alert Rule" : "Create Alert Rule"}</h2>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => { setShowCreateModal(false); setEditingRule(null); resetForm(); }}
                >
                  <X className="w-5 h-5" />
                </Button>
              </div>
              <form className="space-y-4" onSubmit={e => { e.preventDefault(); handleSubmit(); }}>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Rule Name</Label>
                  <Input
                    value={formData.name}
                    onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g., Payment API Downtime"
                    className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4]"
                  />
                </div>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Alert Type</Label>
                  <Select value={formData.triggerType} onValueChange={handleTriggerTypeChange}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="downtime">Downtime</SelectItem>
                      <SelectItem value="latency">Latency</SelectItem>
                      <SelectItem value="error_rate">Error Rate</SelectItem>
                      <SelectItem value="status_code">Status Code</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Condition (JSON)</Label>
                  <textarea
                    value={formData.condition}
                    onChange={e => setFormData(prev => ({ ...prev, condition: e.target.value }))}
                    rows={6}
                    className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4] focus:outline-none font-mono text-sm resize-none"
                    placeholder={conditionTemplates[formData.triggerType]}
                  />
                  <p className="text-xs text-[#64748b] mt-1">Template auto-updates when type changes</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="isActive"
                    checked={formData.isActive}
                    onChange={e => setFormData(prev => ({ ...prev, isActive: e.target.checked }))}
                    className="w-4 h-4 rounded border-[#334155] text-[#06b6d4] focus:ring-[#06b6d4] bg-[#0c0f1d] border"
                  />
                  <Label htmlFor="isActive" className="text-sm font-medium text-white">Active</Label>
                </div>
                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => { setShowCreateModal(false); setEditingRule(null); resetForm(); }}
                    className="flex-1 bg-[#334155] border border-[#475569] text-white hover:bg-[#475569]"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 bg-gradient-to-r from-[#ff4b1f] to-[#06b6d4] hover:shadow-[0_0_20px_rgba(255,75,31,0.4)]"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                    {editingRule ? "Update Rule" : "Create Rule"}
                  </Button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}