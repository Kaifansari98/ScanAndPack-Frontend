import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Platform,
  StatusBar as RNStatusBar,
  Modal,
  TextInput,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, BookOpen, Plus, Clock, X } from "lucide-react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import axios from "@/lib/axios";

export default function MyLeavesNativeScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams();

  const [myLeaves, setMyLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [modalVisible, setModalVisible] = useState(params.openApply === "true");

  // Form states
  const [leaveType, setLeaveType] = useState("CASUAL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const safeTop =
    insets.top > 0
      ? insets.top
      : Platform.OS === "ios"
      ? 44
      : RNStatusBar.currentHeight ?? 24;

  const fetchMyLeaves = async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    try {
      const res = await axios.get("/leaves/requests");
      const raw = res.data?.data ?? res.data;
      const list = Array.isArray(raw)
        ? raw
        : raw?.requests || raw?.rows || raw?.items || [];
      if (Array.isArray(list)) {
        setMyLeaves(list);
      }
    } catch (e) {
      console.log("Error fetching my leaves:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMyLeaves();
  }, []);

  const handleApply = async () => {
    if (!fromDate || !toDate || !reason) {
      Alert.alert("Missing Fields", "Please enter start date, end date, and reason.");
      return;
    }
    setSubmitting(true);
    try {
      await axios.post("/leaves/requests", {
        title: `${leaveType.toUpperCase()} LEAVE`,
        type: leaveType.toUpperCase(),
        start_date: fromDate.trim(),
        end_date: toDate.trim(),
        remark: reason.trim(),
      });
      Alert.alert("Success", "Leave application submitted successfully.");
      setModalVisible(false);
      setFromDate("");
      setToDate("");
      setReason("");
      fetchMyLeaves(true);
    } catch (e: any) {
      console.log("Leave application error:", e?.response?.data || e?.message);
      const errMsg =
        e?.response?.data?.message ||
        e?.message ||
        "Failed to submit leave application.";
      Alert.alert("Error", errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const toYMD = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  const handleDayPress = (day: number) => {
    const picked = new Date(calMonth.getFullYear(), calMonth.getMonth(), day);
    const pickedStr = toYMD(picked);
    if (!fromDate || (fromDate && toDate)) {
      setFromDate(pickedStr);
      setToDate("");
    } else if (pickedStr < fromDate) {
      setFromDate(pickedStr);
      setToDate("");
    } else {
      setToDate(pickedStr);
    }
  };

  const leaveSummary = React.useMemo(() => {
    const pending = myLeaves.filter((l) => String(l.status || "PENDING").toUpperCase() === "PENDING").length;
    const approved = myLeaves.filter((l) => String(l.status || "").toUpperCase() === "APPROVED").length;
    return { available: 12, pending, approved };
  }, [myLeaves]);

  const getLeaveDates = (item: any) => {
    const startRaw = item.from_date || item.start_date || item.fromDate || item.startDate;
    const endRaw = item.to_date || item.end_date || item.toDate || item.endDate;
    const sDate = startRaw ? new Date(startRaw) : null;
    const eDate = endRaw ? new Date(endRaw) : null;
    const validS = sDate && !isNaN(sDate.getTime()) ? sDate : null;
    const validE = eDate && !isNaN(eDate.getTime()) ? eDate : null;

    const monthShort = validS
      ? validS.toLocaleDateString([], { month: "short" }).toUpperCase()
      : "—";
    const dayNum = validS ? String(validS.getDate()).padStart(2, "0") : "—";

    const fmtShort = (d: Date) => d.toLocaleDateString([], { month: "short", day: "2-digit" });
    const fmtFull = (d: Date) => d.toLocaleDateString([], { month: "short", day: "2-digit", year: "numeric" });
    const rangeText =
      validS && validE
        ? validS.toDateString() === validE.toDateString()
          ? fmtFull(validS)
          : `${fmtShort(validS)} – ${fmtFull(validE)}`
        : validS
        ? fmtFull(validS)
        : "—";

    const days =
      validS && validE
        ? Math.max(1, Math.round((validE.getTime() - validS.getTime()) / 86400000) + 1)
        : 1;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const isUpcoming = validS ? validS.getTime() >= todayStart.getTime() : true;

    return { monthShort, dayNum, rangeText, days, isUpcoming };
  };

  const renderLeaveCard = (item: any, index: number) => {
    const status = String(item.status || "PENDING").toUpperCase();
    const isApproved = status === "APPROVED";
    const isRejected = status === "REJECTED";
    const { monthShort, dayNum, rangeText, days } = getLeaveDates(item);
    const rawTitle = (item.leave_type || item.type || item.title || "Casual Leave")
      .toLowerCase()
      .replace(/\b\w/g, (c: string) => c.toUpperCase());

    return (
      <View key={String(item.id ?? index)} style={styles.leaveCard}>
        <View
          style={[
            styles.dateBadge,
            isApproved
              ? styles.dateBadgeApproved
              : isRejected
              ? styles.dateBadgeRejected
              : styles.dateBadgePending,
          ]}
        >
          <Text
            style={[
              styles.dateBadgeMonth,
              isApproved
                ? styles.dateBadgeTextApproved
                : isRejected
                ? styles.dateBadgeTextRejected
                : styles.dateBadgeTextPending,
            ]}
          >
            {monthShort}
          </Text>
          <Text
            style={[
              styles.dateBadgeDay,
              isApproved
                ? styles.dateBadgeTextApproved
                : isRejected
                ? styles.dateBadgeTextRejected
                : styles.dateBadgeTextPending,
            ]}
          >
            {dayNum}
          </Text>
        </View>

        <View style={styles.leaveCardMiddle}>
          <Text style={styles.leaveTitle} numberOfLines={1}>
            {rawTitle}
          </Text>
          <Text style={styles.leaveDateRange}>{rangeText}</Text>
          <View
            style={[
              styles.statusPill,
              isApproved
                ? styles.statusApproved
                : isRejected
                ? styles.statusRejected
                : styles.statusPending,
            ]}
          >
            <Text
              style={[
                styles.statusPillText,
                isApproved
                  ? styles.statusTextApproved
                  : isRejected
                  ? styles.statusTextRejected
                  : styles.statusTextPending,
              ]}
            >
              {status}
            </Text>
          </View>
        </View>

        <Text style={styles.daysCountText}>
          {days} {days === 1 ? "day" : "days"}
        </Text>
      </View>
    );
  };

  const upcomingLeaves = myLeaves.filter((l) => getLeaveDates(l).isUpcoming);
  const pastLeaves = myLeaves.filter((l) => !getLeaveDates(l).isUpcoming);

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: safeTop + 12 }]}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.7}>
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>My Leaves</Text>
          <Text style={styles.headerSub}>Leave balance & requests</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => setModalVisible(true)}
          activeOpacity={0.7}
        >
          <Plus size={20} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.summaryCol}>
          <Text style={styles.summaryValue}>{leaveSummary.available}</Text>
          <Text style={styles.summaryLabel}>Available</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryCol}>
          <Text style={[styles.summaryValue, { color: "#B45309" }]}>{leaveSummary.pending}</Text>
          <Text style={styles.summaryLabel}>Pending</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryCol}>
          <Text style={[styles.summaryValue, { color: "#047857" }]}>{leaveSummary.approved}</Text>
          <Text style={styles.summaryLabel}>Approved</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#4B3A34" />
          <Text style={styles.loadingText}>Loading your leaves...</Text>
        </View>
      ) : (
        <FlatList
          data={myLeaves}
          keyExtractor={(item, index) => String(item.id ?? index)}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchMyLeaves(true);
              }}
              colors={["#4B3A34"]}
              tintColor="#4B3A34"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <BookOpen size={44} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Leaves Applied</Text>
              <Text style={styles.emptySub}>Click the + button above to submit a leave request.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.topRow}>
                <Text style={styles.leaveType}>{item.leave_type || "CASUAL LEAVE"}</Text>
                <View
                  style={[
                    styles.statusPill,
                    String(item.status || "").toUpperCase() === "APPROVED"
                      ? styles.statusApproved
                      : String(item.status || "").toUpperCase() === "REJECTED"
                      ? styles.statusRejected
                      : styles.statusPending,
                  ]}
                >
                  <Text
                    style={[
                      styles.statusPillText,
                      String(item.status || "").toUpperCase() === "APPROVED"
                        ? styles.statusTextApproved
                        : String(item.status || "").toUpperCase() === "REJECTED"
                        ? styles.statusTextRejected
                        : styles.statusTextPending,
                    ]}
                  >
                    {String(item.status || "PENDING").toUpperCase()}
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.detailRow}>
                <Clock size={13} color="#64748B" />
                <Text style={styles.dateRange}>
                  {(() => {
                    const startRaw = item.from_date || item.start_date || item.fromDate || item.startDate;
                    const endRaw = item.to_date || item.end_date || item.toDate || item.endDate;
                    const fmt = (val: any) => {
                      if (!val) return "—";
                      const d = new Date(val);
                      return isNaN(d.getTime())
                        ? String(val)
                        : d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
                    };
                    const s = fmt(startRaw);
                    const e = fmt(endRaw);
                    return s === e ? s : `${s}  to  ${e}`;
                  })()}
                </Text>
              </View>

              {item.reason ? (
                <Text style={styles.reasonText} numberOfLines={2}>
                  {item.reason}
                </Text>
              ) : null}
            </View>
          )}
        />
      )}

      {/* Apply Leave Modal */}
      <Modal visible={modalVisible} animationType="slide" statusBarTranslucent onRequestClose={() => setModalVisible(false)}>
        <View style={styles.applyRoot}>
          <View style={[styles.applyHeader, { paddingTop: safeTop + 12 }]}>
            <TouchableOpacity style={styles.backBtn} onPress={() => setModalVisible(false)} activeOpacity={0.7}>
              <X size={20} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Apply for Leave</Text>
              <Text style={styles.headerSub}>{leaveSummary.available} days available</Text>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.applyScroll} showsVerticalScrollIndicator={false}>
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>LEAVE TYPE</Text>
              <View style={styles.typeSelectorRow}>
                {[
                  { key: "CASUAL", label: "Casual" },
                  { key: "SICK", label: "Sick" },
                  { key: "PAID", label: "Paid" },
                ].map((t) => (
                  <TouchableOpacity
                    key={t.key}
                    style={[
                      styles.typePillBtn,
                      leaveType === t.key && styles.typePillBtnActive,
                    ]}
                    onPress={() => setLeaveType(t.key)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.typePillText,
                        leaveType === t.key && styles.typePillTextActive,
                      ]}
                    >
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Interactive Calendar */}
            <View style={styles.calCard}>
              <View style={styles.calHeaderRow}>
                <TouchableOpacity
                  style={styles.calArrowBtn}
                  onPress={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1))}
                  activeOpacity={0.7}
                >
                  <Text style={styles.calArrowText}>‹</Text>
                </TouchableOpacity>
                <Text style={styles.calMonthTitle}>
                  {calMonth.toLocaleDateString([], { month: "long", year: "numeric" })}
                </Text>
                <TouchableOpacity
                  style={styles.calArrowBtn}
                  onPress={() => setCalMonth(new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1))}
                  activeOpacity={0.7}
                >
                  <Text style={styles.calArrowText}>›</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.calWeekRow}>
                {["S", "M", "T", "W", "T", "F", "S"].map((w, i) => (
                  <Text key={i} style={styles.calWeekText}>{w}</Text>
                ))}
              </View>

              <View style={styles.calGrid}>
                {(() => {
                  const year = calMonth.getFullYear();
                  const month = calMonth.getMonth();
                  const firstDay = new Date(year, month, 1).getDay();
                  const daysInMonth = new Date(year, month + 1, 0).getDate();
                  const cells: (number | null)[] = [
                    ...Array(firstDay).fill(null),
                    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
                  ];
                  return cells.map((day, idx) => {
                    if (!day) return <View key={`empty-${idx}`} style={styles.calCell} />;
                    const cellStr = toYMD(new Date(year, month, day));
                    const isStart = cellStr === fromDate;
                    const isEnd = cellStr === (toDate || fromDate);
                    const inRange = fromDate && toDate && cellStr > fromDate && cellStr < toDate;
                    return (
                      <TouchableOpacity
                        key={cellStr}
                        style={[
                          styles.calCell,
                          inRange && styles.calCellInRange,
                          (isStart || isEnd) && styles.calCellSelected,
                        ]}
                        onPress={() => handleDayPress(day)}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.calDayText,
                            (isStart || isEnd) && styles.calDayTextSelected,
                          ]}
                        >
                          {day}
                        </Text>
                      </TouchableOpacity>
                    );
                  });
                })()}
              </View>
            </View>

            {fromDate ? (
              <View style={styles.selectedSummaryPill}>
                <Text style={styles.selectedSummaryText}>
                  ✓{" "}
                  {(() => {
                    const s = new Date(fromDate);
                    const e = new Date(toDate || fromDate);
                    const days = Math.max(1, Math.round((e.getTime() - s.getTime()) / 86400000) + 1);
                    const fmt = (d: Date) => d.toLocaleDateString([], { month: "short", day: "2-digit" });
                    const left = Math.max(0, leaveSummary.available - days);
                    return `${fmt(s)}${toDate && toDate !== fromDate ? ` – ${fmt(e)}` : ""} · ${days} ${days === 1 ? "day" : "days"} · ${left} left`;
                  })()}
                </Text>
              </View>
            ) : null}

            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>REASON</Text>
              <TextInput
                placeholder="Brief reason for your leave..."
                placeholderTextColor="#94A3B8"
                style={[styles.input, { height: 78, textAlignVertical: "top", backgroundColor: "#FFFFFF", borderRadius: 16 }]}
                multiline
                value={reason}
                onChangeText={setReason}
              />
            </View>

            <TouchableOpacity
              style={[styles.submitPillBtn, submitting && { opacity: 0.7 }]}
              onPress={handleApply}
              disabled={submitting}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>Submit Leave Request</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F6F3EE" },
  header: {
    backgroundColor: "#4B3A34",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 50,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  summaryCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    marginHorizontal: 16,
    marginTop: -30,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 12,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 5,
  },
  summaryCol: { flex: 1, alignItems: "center", gap: 3 },
  summaryValue: { fontSize: 20, fontWeight: "800", color: "#1E293B" },
  summaryLabel: { fontSize: 12, fontWeight: "500", color: "#64748B" },
  summaryDivider: { width: 1, height: 30, backgroundColor: "#E2E8F0" },
  sectionBlock: { gap: 10 },
  sectionLabel: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 1,
    paddingHorizontal: 4,
  },
  leaveCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    gap: 14,
    borderWidth: 1,
    borderColor: "#EFECE6",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  dateBadge: {
    width: 50,
    height: 54,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  dateBadgePending: { backgroundColor: "#FEF3C7" },
  dateBadgeApproved: { backgroundColor: "#D1FAE5" },
  dateBadgeRejected: { backgroundColor: "#FEE2E2" },
  dateBadgeMonth: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  dateBadgeDay: { fontSize: 18, fontWeight: "900", lineHeight: 22 },
  dateBadgeTextPending: { color: "#92400E" },
  dateBadgeTextApproved: { color: "#047857" },
  dateBadgeTextRejected: { color: "#B91C1C" },
  leaveCardMiddle: { flex: 1, gap: 4, alignItems: "flex-start" },
  leaveTitle: { fontSize: 15, fontWeight: "700", color: "#1E293B" },
  leaveDateRange: { fontSize: 12, fontWeight: "500", color: "#64748B" },
  daysCountText: { fontSize: 14, fontWeight: "700", color: "#334155" },
  fabApply: {
    position: "absolute",
    right: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FDE078",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 999,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 6,
  },
  fabApplyText: { fontSize: 15, fontWeight: "800", color: "#3D2E28" },
  applyRoot: { flex: 1, backgroundColor: "#F6F3EE" },
  applyHeader: {
    backgroundColor: "#4B3A34",
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingBottom: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  applyScroll: { padding: 16, gap: 16, paddingBottom: 40 },
  typePillBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
  },
  typePillBtnActive: {
    backgroundColor: "#4B3A34",
    borderColor: "#4B3A34",
  },
  typePillText: { fontSize: 13, fontWeight: "700", color: "#334155" },
  typePillTextActive: { color: "#FFFFFF" },
  calCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#EFECE6",
    gap: 12,
  },
  calHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calArrowBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#F6F3EE",
    alignItems: "center",
    justifyContent: "center",
  },
  calArrowText: { fontSize: 20, fontWeight: "700", color: "#3D2E28", lineHeight: 22 },
  calMonthTitle: { fontSize: 15, fontWeight: "700", color: "#1E293B" },
  calWeekRow: { flexDirection: "row", justifyContent: "space-around" },
  calWeekText: { width: "14.28%", textAlign: "center", fontSize: 12, fontWeight: "600", color: "#94A3B8" },
  calGrid: { flexDirection: "row", flexWrap: "wrap" },
  calCell: {
    width: "14.28%",
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 2,
  },
  calCellInRange: { backgroundColor: "#EDE8E4" },
  calCellSelected: { backgroundColor: "#4B3A34", borderRadius: 19 },
  calDayText: { fontSize: 14, fontWeight: "600", color: "#1E293B" },
  calDayTextSelected: { color: "#FFFFFF", fontWeight: "800" },
  selectedSummaryPill: {
    backgroundColor: "#D1FAE5",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  selectedSummaryText: { fontSize: 13, fontWeight: "700", color: "#047857" },
  submitPillBtn: {
    backgroundColor: "#4B3A34",
    borderRadius: 999,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 4,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitleWrap: { alignItems: "center" },
  headerTitle: { fontSize: 18, fontWeight: "800", color: "#FFFFFF" },
  headerSub: { fontSize: 12, color: "rgba(255,255,255,0.7)" },
  centerContainer: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loadingText: { fontSize: 13, color: "#64748B", fontWeight: "600" },
  listContent: { padding: 16, gap: 12, paddingBottom: 30 },
  emptyContainer: { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: "#64748B" },
  emptySub: { fontSize: 13, color: "#94A3B8" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#64748B",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
    gap: 8,
  },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  leaveType: { fontSize: 15, fontWeight: "700", color: "#0F172A" },
  statusPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  statusApproved: { backgroundColor: "#ECFDF5" },
  statusRejected: { backgroundColor: "#FEF2F2" },
  statusPending: { backgroundColor: "#FFFBEB" },
  statusPillText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.5 },
  statusTextApproved: { color: "#059669" },
  statusTextRejected: { color: "#DC2626" },
  statusTextPending: { color: "#D97706" },
  divider: { height: 1, backgroundColor: "#F1F5F9" },
  detailRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  dateRange: { fontSize: 13, fontWeight: "600", color: "#334155" },
  reasonText: { fontSize: 12, color: "#64748B" },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContainer: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    gap: 14,
    paddingBottom: 36,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  modalTitle: { fontSize: 18, fontWeight: "800", color: "#0F172A" },
  typeSelectorRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  typeChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
  },
  typeChipActive: {
    backgroundColor: "#4B3A34",
    borderColor: "#4B3A34",
  },
  typeChipText: { fontSize: 12, fontWeight: "700", color: "#64748B" },
  typeChipTextActive: { color: "#FFFFFF" },
  inputGroup: { gap: 6 },
  inputLabel: { fontSize: 11, fontWeight: "700", color: "#64748B", letterSpacing: 0.5 },
  input: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#0F172A",
  },
  submitBtn: {
    backgroundColor: "#4B3A34",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    marginTop: 8,
  },
  submitBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
