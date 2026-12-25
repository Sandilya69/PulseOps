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
  User,
  Calendar,
  Clock,
  Bell,
  Mail,
  Phone,
  Trash2,
  Edit,
  Copy,
  X,
  Loader2,
  Save,
  RotateCcw,
  Users,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type RotationType = "daily" | "weekly" | "custom";

interface OnCallMember {
  id: string;
  userId: string;
  order: number;
  user: {
    id: string;
    name: string;
    email: string;
    phoneNumber: string | null;
    avatarUrl: string | null;
  };
}

interface EscalationRule {
  id: string;
  level: number;
  delayMinutes: number;
  channels: string[];
}

interface OnCallSchedule {
  id: string;
  orgId: string;
  name: string;
  description: string | null;
  timezone: string;
  rotationType: RotationType;
  handoffTime: string;
  handoffDay: number;
  active: boolean;
  createdAt: string;
  members: OnCallMember[];
  escalationRules: EscalationRule[];
  _count?: { shifts: number };
}

interface OnCallShift {
  id: string;
  scheduleId: string;
  userId: string;
  startAt: string;
  endAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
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

const rotationLabels: Record<RotationType, string> = {
  daily: "Daily",
  weekly: "Weekly",
  custom: "Custom",
};

const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const channelOptions = [
  { value: "push", label: "Push" },
  { value: "sms", label: "SMS" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone Call" },
  { value: "slack", label: "Slack" },
  { value: "pagerduty", label: "PagerDuty" },
];

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getInitials(name: string) {
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

function formatChannels(channels: string[]) {
  return channels.map(c => channelOptions.find(opt => opt.value === c)?.label || c).join(", ");
}

export default function OnCallSchedulesPage() {
  const { organization } = useAuthStore();
  const [activeTab, setActiveTab] = useState<"schedules" | "shifts">("schedules");
  const [schedules, setSchedules] = useState<OnCallSchedule[]>([]);
  const [shifts, setShifts] = useState<OnCallShift[]>([]);
  const [loading, setLoading] = useState(false);
  const [shiftsLoading, setShiftsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<OnCallSchedule | null>(null);
  const [selectedSchedule, setSelectedSchedule] = useState<OnCallSchedule | null>(null);

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    timezone: "UTC",
    rotationType: "weekly" as RotationType,
    handoffTime: "09:00",
    handoffDay: 1,
    memberIds: [] as string[],
    escalationRules: [
      { level: 1, delayMinutes: 0, channels: ["email", "whatsapp", "phone"] },
      { level: 2, delayMinutes: 5, channels: ["phone", "slack"] },
      { level: 3, delayMinutes: 15, channels: ["phone", "email", "pagerduty"] },
    ],
  });
  const [submitting, setSubmitting] = useState(false);

  // Fetch users for member selection
  const [users, setUsers] = useState<Array<{ id: string; name: string; email: string; phoneNumber: string | null }>>([]);

  useEffect(() => {
    fetchSchedules();
    fetchUsers();
  }, [organization?.id, page, activeFilter, search]);

  useEffect(() => {
    if (selectedSchedule) {
      fetchShifts(selectedSchedule.id);
    }
  }, [selectedSchedule, activeTab]);

  const fetchUsers = async () => {
    if (!organization?.id) return;
    try {
      const res = await api.get<ApiResponse<Array<{ id: string; name: string; email: string; phoneNumber: string | null }>>>(
        `/organizations/${organization.id}/users?limit=100`
      );
      setUsers(res.data?.data ?? []);
    } catch (error) {
      console.error("Failed to fetch users:", error);
    }
  };

  const fetchSchedules = async () => {
    if (!organization?.id) return;
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", page.toString());
      params.set("limit", "20");
      if (activeFilter !== "all") params.set("active", (activeFilter === "active").toString());
      if (search) params.set("search", search);
      const res = await api.get<ApiResponse<OnCallSchedule[]>>(
        `/organizations/${organization.id}/oncall/schedules?${params}`
      );
      setSchedules(res.data?.data ?? []);
      setTotal(res.data?.pagination?.total ?? 0);
    } catch (error) {
      console.error("Failed to fetch schedules:", error);
      toast.error("Failed to load schedules");
    } finally {
      setLoading(false);
    }
  };

  const fetchShifts = async (scheduleId: string) => {
    if (!organization?.id) return;
    setShiftsLoading(true);
    try {
      const res = await api.get<ApiResponse<OnCallShift[]>>(
        `/organizations/${organization.id}/oncall/schedules/${scheduleId}/shifts`
      );
      setShifts(res.data?.data ?? []);
    } catch (error) {
      console.error("Failed to fetch shifts:", error);
    } finally {
      setShiftsLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!organization?.id) return;
    if (!formData.name.trim()) {
      toast.error("Schedule name is required");
      return;
    }
    if (formData.memberIds.length === 0) {
      toast.error("At least one member required");
      return;
    }
    if (formData.escalationRules.length === 0) {
      toast.error("At least one escalation rule required");
      return;
    }

    setSubmitting(true);
    try {
      const url = editingSchedule
        ? `/organizations/${organization.id}/oncall/schedules/${editingSchedule.id}`
        : `/organizations/${organization.id}/oncall/schedules`;

      if (editingSchedule) {
        await api.patch<ApiResponse<OnCallSchedule>>(url, formData);
      } else {
        await api.post<ApiResponse<OnCallSchedule>>(url, formData);
      }

      toast.success(editingSchedule ? "Schedule updated" : "Schedule created");
      setShowCreateModal(false);
      setEditingSchedule(null);
      resetForm();
      fetchSchedules();
    } catch (error) {
      console.error("Failed to save schedule:", error);
      toast.error((isAxiosError(error) && error.response?.data?.message) || "Failed to save schedule");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (scheduleId: string) => {
    if (!organization?.id) return;
    if (!confirm("Delete this on-call schedule?")) return;
    try {
      await api.delete(`/organizations/${organization.id}/oncall/schedules/${scheduleId}`);
      toast.success("Schedule deleted");
      fetchSchedules();
    } catch (error) {
      console.error("Failed to delete schedule:", error);
      toast.error("Failed to delete schedule");
    }
  };

  const handleToggleActive = async (schedule: OnCallSchedule) => {
    if (!organization?.id) return;
    try {
      await api.patch<ApiResponse<OnCallSchedule>>(
        `/organizations/${organization.id}/oncall/schedules/${schedule.id}`,
        { active: !schedule.active }
      );
      fetchSchedules();
    } catch (error) {
      console.error("Failed to toggle schedule:", error);
      toast.error("Failed to update schedule");
    }
  };

  const handleEdit = (schedule: OnCallSchedule) => {
    setEditingSchedule(schedule);
    setFormData({
      name: schedule.name,
      description: schedule.description || "",
      timezone: schedule.timezone,
      rotationType: schedule.rotationType,
      handoffTime: schedule.handoffTime,
      handoffDay: schedule.handoffDay,
      memberIds: schedule.members.map(m => m.userId),
      escalationRules: schedule.escalationRules.map(r => ({
        level: r.level,
        delayMinutes: r.delayMinutes,
        channels: r.channels,
      })),
    });
    setShowCreateModal(true);
  };

  const handleGenerateShifts = async (scheduleId: string) => {
    if (!organization?.id) return;
    try {
      await api.post(
        `/organizations/${organization.id}/oncall/schedules/${scheduleId}/shifts/generate`,
        { weeks: 4 }
      );
      toast.success("Shifts generated for 4 weeks");
      fetchShifts(scheduleId);
    } catch (error) {
      console.error("Failed to generate shifts:", error);
      toast.error("Failed to generate shifts");
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      timezone: "UTC",
      rotationType: "weekly",
      handoffTime: "09:00",
      handoffDay: 1,
      memberIds: [],
      escalationRules: [
        { level: 1, delayMinutes: 0, channels: ["email", "whatsapp", "phone"] },
        { level: 2, delayMinutes: 5, channels: ["phone", "slack"] },
        { level: 3, delayMinutes: 15, channels: ["phone", "email", "pagerduty"] },
      ],
    });
  };

  const filteredSchedules = schedules.filter(s => {
    const matchesSearch = s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.description?.toLowerCase().includes(search.toLowerCase());
    const matchesActive = activeFilter === "all" ||
      (activeFilter === "active" && s.active) ||
      (activeFilter === "inactive" && !s.active);
    return matchesSearch && matchesActive;
  });

  const currentShifts = shifts.filter(s => new Date(s.startAt) <= new Date() && new Date(s.endAt) > new Date());
  const upcomingShifts = shifts.filter(s => new Date(s.startAt) > new Date());

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">On-Call Schedules</h1>
          <p className="text-[#94a3b8] mt-1">Manage on-call rotations and escalation policies</p>
        </div>
        <Button
          onClick={() => { resetForm(); setEditingSchedule(null); setShowCreateModal(true); }}
          className="bg-gradient-to-r from-[#ff4b1f] to-[#06b6d4] hover:shadow-[0_0_20px_rgba(255,75,31,0.4)]"
        >
          <Plus className="w-4 h-4 mr-2" />
          Create Schedule
        </Button>
      </div>

      <div className="flex gap-2 bg-[#1e293b]/50 backdrop-blur-sm rounded-xl p-1 border border-[#334155] mb-6">
        <Button
          variant={activeTab === "schedules" ? "default" : "ghost"}
          onClick={() => setActiveTab("schedules")}
          className="px-4 py-2 rounded-lg text-sm font-medium transition-colors flex-1"
        >
          Schedules
        </Button>
        <Button
          variant={activeTab === "shifts" ? "default" : "ghost"}
          onClick={() => setActiveTab("shifts")}
          className="px-4 py-2 rounded-lg text-sm font-medium transition-colors flex-1"
        >
          Upcoming Shifts
        </Button>
      </div>

      {activeTab === "schedules" && (
        <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl border border-[#334155] overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-[#06b6d4] animate-spin" />
            </div>
          ) : filteredSchedules.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="w-12 h-12 text-[#334155] mx-auto mb-4" />
              <h3 className="text-lg font-medium text-[#94a3b8] mb-2">No on-call schedules found</h3>
              <p className="text-[#64748b] mb-6">Create your first on-call rotation</p>
              <Button
                onClick={() => { resetForm(); setEditingSchedule(null); setShowCreateModal(true); }}
                className="bg-gradient-to-r from-[#ff4b1f] to-[#06b6d4] hover:shadow-[0_0_20px_rgba(255,75,31,0.4)]"
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Schedule
              </Button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#334155] bg-[#0c0f1d]/50">
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Schedule</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden md:table-cell">Rotation</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden lg:table-cell">Members</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden lg:table-cell">Escalation</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden xl:table-cell">Handoff</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Status</th>
                      <th className="px-6 py-4 text-right text-xs font-semibold text-[#64748b] uppercase tracking-wider">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#334155]/50">
                    {filteredSchedules.map((schedule) => (
                      <tr key={schedule.id} className="hover:bg-[#334155]/30 transition-colors">
                        <td className="px-6 py-4">
                          <p className="font-medium text-white">{schedule.name}</p>
                          <p className="text-sm text-[#64748b] truncate max-w-xs">{schedule.description || "No description"}</p>
                        </td>
                        <td className="px-6 py-4 hidden md:table-cell">
                          <span className="px-2 py-0.5 text-xs bg-[#334155] rounded text-[#94a3b8] capitalize">{rotationLabels[schedule.rotationType]}</span>
                        </td>
                        <td className="px-6 py-4 hidden lg:table-cell">
                          <div className="flex -space-x-2">
                            {schedule.members.slice(0, 3).map(member => (
                              <div key={member.userId} className="w-8 h-8 rounded-full bg-gradient-to-br from-[#ff4b1f] to-[#06b6d4] flex items-center justify-center text-white text-xs font-bold border-2 border-[#0c0f1d]">
                                {getInitials(member.user.name)}
                              </div>
                            ))}
                            {schedule.members.length > 3 && (
                              <div className="w-8 h-8 rounded-full bg-[#334155] flex items-center justify-center text-white text-xs font-bold border-2 border-[#0c0f1d]">
                                +{schedule.members.length - 3}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 hidden lg:table-cell">
                          <span className="px-2 py-0.5 text-xs bg-[#06b6d4]/20 rounded text-[#06b6d4]">{schedule.escalationRules.length} levels</span>
                        </td>
                        <td className="px-6 py-4 hidden xl:table-cell text-[#64748b]">
                          {dayLabels[schedule.handoffDay]} at {schedule.handoffTime} {schedule.timezone}
                        </td>
                        <td className="px-6 py-4">
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={schedule.active}
                              onChange={() => handleToggleActive(schedule)}
                              className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-600 peer-focus:ring-2 peer-focus:ring-[#06b6d4] rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#06b6d4]"></div>
                          </label>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => { setSelectedSchedule(schedule); fetchShifts(schedule.id); }}
                              className="text-[#06b6d4] border-[#06b6d4] hover:bg-[#06b6d4]/10"
                            >
                              <Calendar className="w-4 h-4 mr-1" /> Shifts
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleGenerateShifts(schedule.id)}
                              className="text-[#ff4b1f] border-[#ff4b1f] hover:bg-[#ff4b1f]/10"
                            >
                              <RotateCcw className="w-4 h-4 mr-1" /> Generate
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleEdit(schedule)}
                              className="text-white border-white hover:bg-white/10"
                            >
                              <Edit className="w-4 h-4 mr-1" /> Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleDelete(schedule.id)}
                              className="text-red-400 border-red-400 hover:bg-red-400/10"
                            >
                              <Trash2 className="w-4 h-4 mr-1" /> Delete
                            </Button>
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
                    Showing {(page - 1) * 20 + 1} to {Math.min(page * 20, total)} of {total} schedules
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
      )}

      {activeTab === "shifts" && (
        <div className="bg-[#1e293b]/50 backdrop-blur-sm rounded-2xl border border-[#334155] overflow-hidden">
          {shiftsLoading ? (
            <div className="p-12 flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-[#06b6d4] animate-spin" />
            </div>
          ) : shifts.length === 0 ? (
            <div className="p-12 text-center">
              <Calendar className="w-12 h-12 text-[#334155] mx-auto mb-4" />
              <h3 className="text-lg font-medium text-[#94a3b8] mb-2">No shifts found</h3>
              <p className="text-[#64748b] mb-6">Select a schedule and generate shifts</p>
            </div>
          ) : (
            <>
              {currentShifts.length > 0 && (
                <div className="border-b border-[#334155] bg-[#06b6d4]/5">
                  <div className="px-6 py-3 text-sm font-semibold text-[#06b6d4]">Currently On-Call</div>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-[#334155] bg-[#0c0f1d]/50">
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">On-Call Engineer</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden md:table-cell">Schedule</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider">Period</th>
                      <th className="px-6 py-4 text-left text-xs font-semibold text-[#64748b] uppercase tracking-wider hidden lg:table-cell">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#334155]/50">
                    {[...currentShifts, ...upcomingShifts].map((shift) => (
                      <tr key={shift.id} className={`hover:bg-[#334155]/30 transition-colors ${currentShifts.includes(shift) ? "bg-[#06b6d4]/10" : ""}`}>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#ff4b1f] to-[#06b6d4] flex items-center justify-center text-white font-bold">
                              {getInitials(shift.user.name)}
                            </div>
                            <div>
                              <p className="font-medium text-white">{shift.user.name}</p>
                              {currentShifts.includes(shift) && (
                                <span className="text-xs text-[#06b6d4] font-medium">Currently on-call</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 hidden md:table-cell text-[#94a3b8]">
                          {selectedSchedule?.name}
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col gap-1">
                            <span className="text-white">{formatDate(shift.startAt)} - {formatDate(shift.endAt)}</span>
                            <span className="text-xs text-[#64748b]">{formatTime(shift.startAt)} - {formatTime(shift.endAt)} UTC</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 hidden lg:table-cell">
                          {currentShifts.includes(shift) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/20 text-green-400 border-green-500/30">
                              <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" /> On-Call Now
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-500/20 text-yellow-400 border-yellow-500/30">
                              <Clock className="w-3 h-3" /> Upcoming
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      <AnimatePresence>
        {showCreateModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
            onClick={() => { setShowCreateModal(false); setEditingSchedule(null); resetForm(); }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="bg-[#1e293b] border border-[#334155] rounded-2xl p-6 w-full max-w-3xl max-h-[90vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold">{editingSchedule ? "Edit On-Call Schedule" : "Create On-Call Schedule"}</h2>
                <Button variant="ghost" size="icon" onClick={() => { setShowCreateModal(false); setEditingSchedule(null); resetForm(); }}>
                  <X className="w-5 h-5" />
                </Button>
              </div>
              <form className="space-y-4" onSubmit={e => { e.preventDefault(); handleSubmit(); }}>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Schedule Name</Label>
                  <Input
                    value={formData.name}
                    onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                    placeholder="e.g., Primary On-Call"
                    className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4]"
                  />
                </div>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Description</Label>
                  <textarea
                    value={formData.description}
                    onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
                    placeholder="Describe this rotation..."
                    rows={2}
                    className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white placeholder-[#64748b] focus:border-[#06b6d4] focus:outline-none resize-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Rotation Type</Label>
                    <Select value={formData.rotationType} onValueChange={v => setFormData(prev => ({ ...prev, rotationType: v as RotationType }))}>
                      <SelectTrigger className="w-full bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white focus:border-[#06b6d4]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="daily">Daily</SelectItem>
                        <SelectItem value="weekly">Weekly</SelectItem>
                        <SelectItem value="custom">Custom</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Timezone</Label>
                    <Select value={formData.timezone} onValueChange={v => setFormData(prev => ({ ...prev, timezone: v }))}>
                      <SelectTrigger className="w-full bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white focus:border-[#06b6d4]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="UTC">UTC</SelectItem>
                        <SelectItem value="America/New_York">America/New_York</SelectItem>
                        <SelectItem value="America/Los_Angeles">America/Los_Angeles</SelectItem>
                        <SelectItem value="Europe/London">Europe/London</SelectItem>
                        <SelectItem value="Asia/Kolkata">Asia/Kolkata</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Handoff Day</Label>
                    <Select value={String(formData.handoffDay)} onValueChange={v => setFormData(prev => ({ ...prev, handoffDay: parseInt(v) }))}>
                      <SelectTrigger className="w-full bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white focus:border-[#06b6d4]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {dayLabels.map((day, i) => <SelectItem key={i} value={String(i)}>{day}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Handoff Time</Label>
                    <Input
                      type="time"
                      value={formData.handoffTime}
                      onChange={e => setFormData(prev => ({ ...prev, handoffTime: e.target.value }))}
                      className="bg-[#0c0f1d] border border-[#334155] rounded-xl px-4 py-2.5 text-white focus:border-[#06b6d4]"
                    />
                  </div>
                </div>
<div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Team Members</Label>
                  <div className="flex flex-wrap gap-2">
                    {users.map(user => (
                      <Label key={user.id} className="flex items-center gap-2 px-3 py-1.5 bg-[#0c0f1d] border border-[#334155] rounded-lg text-sm text-white hover:border-[#06b6d4] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.memberIds.includes(user.id)}
                          onChange={e => setFormData(prev => ({
                            ...prev,
                            memberIds: e.target.checked
                              ? [...prev.memberIds, user.id]
                              : prev.memberIds.filter(id => id !== user.id)
                          }))}
                          className="w-4 h-4 rounded border-[#334155] text-[#06b6d4] focus:ring-[#06b6d4] bg-[#0c0f1d] border"
                        />
                        <span>{user.name} ({user.email})</span>
                      </Label>
                    ))}
                    {users.length === 0 && (
                      <span className="text-sm text-[#64748b]">No users found in organization</span>
                    )}
                  </div>
                </div>
                <div>
                  <Label className="block text-sm font-medium text-[#94a3b8] mb-2">Escalation Policy</Label>
                  <div className="space-y-2">
                    {formData.escalationRules.map((rule, idx) => (
                      <div key={idx} className="flex items-center gap-3 p-3 bg-[#0c0f1d] border border-[#334155] rounded-xl">
                        <span className="px-2 py-1 text-xs font-bold bg-[#06b6d4] text-white rounded">Level {rule.level}</span>
                        <Input
                          type="number"
                          placeholder="Delay (min)"
                          value={rule.delayMinutes}
                          onChange={e => setFormData(prev => ({
                            ...prev,
                            escalationRules: prev.escalationRules.map((r, i) => i === idx ? { ...r, delayMinutes: parseInt(e.target.value) } : r)
                          }))}
                          className="w-24 bg-[#0c0f1d] border border-[#334155] rounded-lg px-3 py-2 text-white focus:border-[#06b6d4]"
                          min={0}
                        />
                        <span className="text-xs text-[#64748b]">min delay</span>
                        <div className="flex flex-wrap gap-1 ml-auto">
                          {channelOptions.map(ch => (
                            <Label key={`${idx}-${ch.value}`} className="flex items-center gap-1 px-2 py-0.5 bg-[#0c0f1d] border border-[#334155] rounded text-xs text-white hover:border-[#06b6d4] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={rule.channels.includes(ch.value)}
                                onChange={e => setFormData(prev => ({
                                  ...prev,
                                  escalationRules: prev.escalationRules.map((r, i) => i === idx
                                    ? { ...r, channels: e.target.checked ? [...r.channels, ch.value] : r.channels.filter(c => c !== ch.value) }
                                    : r
                                  )
                                }))}
                                className="w-3 h-3 rounded border-[#334155] text-[#06b6d4] focus:ring-[#06b6d4] bg-[#0c0f1d] border"
                              />
                              {ch.label}
                            </Label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => { setShowCreateModal(false); setEditingSchedule(null); resetForm(); }}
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
                    {editingSchedule ? "Update Schedule" : "Create Schedule"}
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
