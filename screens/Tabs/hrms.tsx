import { colors } from "@/components/theme/colors";
import { RootState } from "@/redux/store";
import axios, { cacheAuthToken } from "@/lib/axios";
import { useAuth } from "@/hooks/useAuth";
import { useRouter } from "expo-router";
import {
  AlertCircle,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronRight,
  Clock,
  FileClock,
  LogIn,
  LogOut,
  MapPin,
  MapPinned,
  Menu,
  Shield,
  Sparkles,
  Users,
  X,
  FileText,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as Location from "expo-location";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Reanimated, {
  Easing as ReanimatedEasing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";

const { width: SCREEN_WIDTH } = Dimensions.get("window");

const HRMS_MENU_ITEMS: {
  key: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  iconColor: string;
  iconBg: string;
  roles: ("super-admin" | "all")[];
}[] = [
  {
    key: "employees-attendance",
    title: "Attendance Records",
    subtitle: "Realtime staff presence, check-in & check-out times",
    icon: CalendarCheck,
    iconColor: "#2563EB",
    iconBg: "#EFF6FF",
    roles: ["all"],
  },
  {
    key: "apply-leave",
    title: "Apply for Leave",
    subtitle: "Submit a new leave application for approval",
    icon: CalendarDays,
    iconColor: "#D97706",
    iconBg: "#FFFBEB",
    roles: ["all"],
  },
  {
    key: "my-leaves",
    title: "My Leaves",
    subtitle: "Check leave balances & approval status",
    icon: BookOpen,
    iconColor: "#0891B2",
    iconBg: "#F0F9FF",
    roles: ["all"],
  },
  {
    key: "attendance-logs",
    title: "Attendance Logs",
    subtitle: "Complete audit history of punch in & punch out events",
    icon: FileClock,
    iconColor: "#7C3AED",
    iconBg: "#F5F3FF",
    roles: ["super-admin"],
  },
  {
    key: "employees-master",
    title: "Employees Master",
    subtitle: "Manage employee profiles, designations & records",
    icon: Users,
    iconColor: "#4B3A34",
    iconBg: "#FFF5ED",
    roles: ["super-admin"],
  },
  {
    key: "leaves-management",
    title: "Leaves Management",
    subtitle: "Review, approve or reject staff leave applications",
    icon: CalendarDays,
    iconColor: "#059669",
    iconBg: "#ECFDF5",
    roles: ["super-admin"],
  },
  {
    key: "geo-fencing",
    title: "Attendance Geo-Fencing",
    subtitle: "Configure office & site GPS perimeters & authorized radius",
    icon: MapPinned,
    iconColor: "#DC2626",
    iconBg: "#FEF2F2",
    roles: ["super-admin"],
  },
  {
    key: "complaints",
    title: "Employee Complaints",
    subtitle: "Track, inspect & resolve workplace grievances",
    icon: AlertCircle,
    iconColor: "#D97706",
    iconBg: "#FFFBEB",
    roles: ["all"],
  },
];

function normalizeRole(raw: any): string {
  if (!raw) return "";
  if (typeof raw === "string") return raw.toLowerCase().trim().replace(/[ _]+/g, "-");
  if (typeof raw === "object") {
    return (
      (raw.user_type as string | undefined)?.toLowerCase().trim().replace(/[ _]+/g, "-") ??
      (raw.name as string | undefined)?.toLowerCase().trim().replace(/[ _]+/g, "-") ??
      ""
    );
  }
  return "";
}

export default function HrmsTabScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { logout } = useAuth();

  const user = useSelector((state: RootState) => state.auth.user);
  const userRole = normalizeRole(user?.user_type);
  const isSuperAdmin = userRole === "super-admin" || (user as any)?.is_super_admin;

  const [menuVisible, setMenuVisible] = useState(false);
  const drawerWidth = useMemo(() => Math.min(Dimensions.get("window").width * 0.74, 290), []);
  const drawerTranslateX = useSharedValue(-Math.min(Dimensions.get("window").width * 0.74, 290));
  const backdropOpacity = useSharedValue(0);

  const drawerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: drawerTranslateX.value }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  // Workspace & stats state
  const [workspace, setWorkspace] = useState<any>(null);
  const [employeeCount, setEmployeeCount] = useState<number>(0);
  const [locationsCount, setLocationsCount] = useState<number>(0);
  const [leavesCount, setLeavesCount] = useState<number>(0);
  const [complaintsCount, setComplaintsCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [punching, setPunching] = useState<"IN" | "OUT" | false>(false);
  const [currentTime, setCurrentTime] = useState(new Date());

  // Clock updates every second without causing bottom sheet re-render
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const safeTop =
    insets.top > 0
      ? insets.top
      : Platform.OS === "ios"
      ? 44
      : RNStatusBar.currentHeight ?? 24;

  const fetchData = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    try {
      if (isSuperAdmin) {
        const vendorId = user?.vendor_id;
        const [empRes, locRes, leaveRes, compRes] = await Promise.allSettled([
          vendorId ? axios.get(`/users/vendor/${vendorId}`) : Promise.resolve({ data: [] }),
          axios.get("/attendance/locations"),
          axios.get("/leaves/requests", { params: { mode: "admin" } }),
          axios.get("/complaints"),
        ]);

        if (empRes.status === "fulfilled") {
          const list = empRes.value.data?.data || empRes.value.data?.users || empRes.value.data || [];
          if (Array.isArray(list)) setEmployeeCount(list.length);
        }
        if (locRes.status === "fulfilled") {
          const list = locRes.value.data?.data?.locations || locRes.value.data?.data || [];
          if (Array.isArray(list)) setLocationsCount(list.length);
        }
        if (leaveRes.status === "fulfilled") {
          const resData = leaveRes.value.data?.data;
          const pendingCount = resData?.counts?.PENDING;
          const totalCount = resData?.total;
          const list = resData?.items || resData?.requests || resData || [];
          if (typeof pendingCount === "number") {
            setLeavesCount(pendingCount);
          } else if (typeof totalCount === "number") {
            setLeavesCount(totalCount);
          } else if (Array.isArray(list)) {
            setLeavesCount(list.length);
          }
        }
        if (compRes.status === "fulfilled") {
          const list = compRes.value.data?.data?.complaints || compRes.value.data?.data || [];
          if (Array.isArray(list)) setComplaintsCount(list.length);
        }
      } else {
        const res = await axios.get("/attendance/workspace");
        if (res.data?.success && res.data?.data) {
          setWorkspace(res.data.data);
        }
      }
    } catch (e) {
      console.log("Error loading HRMS overview:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isSuperAdmin, user?.vendor_id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // 60FPS UI-Thread Left Drawer open/close
  const openMenu = useCallback(() => {
    drawerTranslateX.value = -drawerWidth;
    backdropOpacity.value = 0;
    setMenuVisible(true);
    requestAnimationFrame(() => {
      drawerTranslateX.value = withTiming(0, {
        duration: 220,
        easing: ReanimatedEasing.out(ReanimatedEasing.cubic),
      });
      backdropOpacity.value = withTiming(1, {
        duration: 200,
        easing: ReanimatedEasing.out(ReanimatedEasing.quad),
      });
    });
  }, [drawerTranslateX, backdropOpacity, drawerWidth]);

  const closeMenu = useCallback(() => {
    backdropOpacity.value = withTiming(0, { duration: 160 });
    drawerTranslateX.value = withTiming(
      -drawerWidth,
      {
        duration: 180,
        easing: ReanimatedEasing.in(ReanimatedEasing.cubic),
      },
      (finished) => {
        if (finished) {
          runOnJS(setMenuVisible)(false);
        }
      }
    );
  }, [drawerTranslateX, backdropOpacity, drawerWidth]);

  const navigateToSection = (key: string) => {
    closeMenu();
    // Small timeout ensures sheet dismissal finishes smoothly before navigation
    setTimeout(() => {
      switch (key) {
        case "employees-master":
          router.push("/hrms/employees-master" as any);
          break;
        case "employees-attendance":
          router.push("/hrms/employees-attendance" as any);
          break;
        case "apply-leave":
          router.push({ pathname: "/hrms/my-leaves", params: { openApply: "true" } } as any);
          break;
        case "attendance-logs":
          router.push("/hrms/attendance-logs" as any);
          break;
        case "leaves-management":
          router.push("/hrms/leaves-management" as any);
          break;
        case "geo-fencing":
          router.push("/hrms/geo-fencing" as any);
          break;
        case "complaints":
          router.push("/hrms/complaints" as any);
          break;
        case "my-leaves":
          router.push("/hrms/my-leaves" as any);
          break;
      }
    }, 150);
  };

  const handlePunch = async (punchType: "IN" | "OUT") => {
    setPunching(punchType);
    try {
      let coords: { latitude?: number; longitude?: number; accuracy?: number } = {};
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          let loc: Location.LocationObject | null = null;
          try {
            // First try fresh current position with 12s timeout and Lowest/Balanced accuracy for quick satellite fix
            const locPromise = Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            const timeoutPromise = new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error("Timeout")), 12000)
            );
            loc = await Promise.race([locPromise, timeoutPromise]);
          } catch {
            // Fallback immediately to last known position so punch never fails if GPS fix takes too long indoors
            loc = await Location.getLastKnownPositionAsync({
              maxAge: 300000, // within last 5 minutes
            });
          }

          if (!loc) {
            // Final attempt with Lowest accuracy (cell tower / wifi) if satellite still not responding
            loc = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Lowest,
            });
          }

          if (loc?.coords) {
            coords = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              accuracy: loc.coords.accuracy ?? undefined,
            };
          } else {
            throw new Error("Unable to retrieve coordinates. Please turn on device GPS and ensure location services are enabled.");
          }
        } else {
          Alert.alert(
            "Location Permission Required",
            "Please allow location access to punch attendance within your workplace radius."
          );
          setPunching(false);
          return;
        }
      } catch (locErr: any) {
        Alert.alert(
          "Location Error",
          locErr?.message || "Unable to fetch current location. Please make sure GPS is turned on and try again."
        );
        setPunching(false);
        return;
      }

      const res = await axios.post("/attendance/punch", {
        action: punchType,
        source: "PHONE",
        work_location: "OFFICE",
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
      });

      if (res.data?.success) {
        Alert.alert(
          "Success",
          `Checked ${punchType === "IN" ? "In" : "Out"} successfully!`
        );
        fetchData(true);
      }
    } catch (e: any) {
      console.log("Punch error response:", e?.response?.data || e?.message);
      Alert.alert(
        "Punch Failed",
        e?.response?.data?.message || e?.message || `Unable to record check-${punchType.toLowerCase()}.`
      );
    } finally {
      setPunching(false);
    }
  };

  const currentRecord = workspace?.current || workspace?.today || workspace?.today_attendance;
  // If current session is open (check_in exists and check_out is null), employee is currently IN.
  // If check_out exists, that session is completed, so employee is NOT in (can check in again).
  const isCheckedIn = !!currentRecord?.check_in && !currentRecord?.check_out;
  const isCheckedOut = !isCheckedIn;

  const visibleMenuItems = HRMS_MENU_ITEMS.filter((item) => {
    if (isSuperAdmin) {
      // Super Admin manages leaves via "Leaves Management", doesn't need "My Leaves" or "Apply for Leave"
      if (item.key === "my-leaves" || item.key === "apply-leave") return false;
      return true;
    }
    // Normal employees only see items configured for 'all'
    return item.roles.includes("all");
  });

  return (
    <View style={styles.root}>
      {/* ── 1. Hero Header Banner ── */}
      <View style={[styles.heroBanner, !isSuperAdmin && styles.heroBannerEmployee, { paddingTop: safeTop + 10 }]}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroLeftGroup}>
            <TouchableOpacity
              style={styles.menuHeaderBtn}
              onPress={openMenu}
              activeOpacity={0.7}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Menu size={22} color="#FFFFFF" strokeWidth={2.2} />
            </TouchableOpacity>

            <View style={styles.headerTitleBlock}>
              <Text style={styles.headerSub}>
                {isSuperAdmin ? "Super Admin Command Center" : "Attendance & Staff Portal"}
              </Text>
              <Text style={styles.headerTitle}>HRMS</Text>
            </View>
          </View>

          <View style={[styles.heroRolePill, isSuperAdmin && styles.heroRolePillAdmin]}>
            <Text style={[styles.heroRolePillText, isSuperAdmin && styles.heroRolePillTextAdmin]}>
              {isSuperAdmin ? "Super Admin" : "Employee Mode"}
            </Text>
          </View>
        </View>

        {!isSuperAdmin && (
          <View style={styles.heroClockBlock}>
            <View style={styles.heroClockRow}>
              <Text style={styles.heroClockMain}>
                {currentTime
                  .toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true })
                  .replace(/\s?(AM|PM|am|pm)$/i, "")}
              </Text>
              <Text style={styles.heroClockMeridiem}>
                {currentTime.getHours() >= 12 ? "PM" : "AM"}
              </Text>
            </View>
            <Text style={styles.heroDateText}>
              {currentTime.toLocaleDateString([], {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </Text>
          </View>
        )}
      </View>

      {/* ── 2. Scrollable Body Content ── */}
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          !isSuperAdmin && styles.scrollContentEmployee,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchData(true);
            }}
            colors={["#4B3A34"]}
            tintColor="#4B3A34"
          />
        }
      >

        {/* ══════════════════════════════════════════════════════════ */}
        {/* SUPER ADMIN VIEW (NO IN/OUT BUTTONS)                       */}
        {/* ══════════════════════════════════════════════════════════ */}
        {isSuperAdmin ? (
          <>
            {/* Live Clock Card */}
            <View style={styles.clockCard}>
              <View style={styles.clockIconWrap}>
                <Clock size={28} color="#4B3A34" />
              </View>
              <Text style={styles.liveClockText}>
                {currentTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </Text>
              <Text style={styles.liveDateText}>
                {currentTime.toLocaleDateString([], {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </Text>
            </View>

            {/* Admin Overview Stats Grid */}
            <Text style={styles.sectionHeading}>ORGANIZATION OVERVIEW</Text>
            <View style={styles.adminGrid}>
              <TouchableOpacity
                style={styles.adminStatCard}
                onPress={() => navigateToSection("employees-master")}
                activeOpacity={0.85}
              >
                <View style={[styles.adminStatIcon, { backgroundColor: "#FFF5ED" }]}>
                  <Users size={22} color="#4B3A34" />
                </View>
                <Text style={styles.adminStatNumber}>{employeeCount}</Text>
                <Text style={styles.adminStatLabel}>Total Staff</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.adminStatCard}
                onPress={() => navigateToSection("geo-fencing")}
                activeOpacity={0.85}
              >
                <View style={[styles.adminStatIcon, { backgroundColor: "#FEF2F2" }]}>
                  <MapPinned size={22} color="#DC2626" />
                </View>
                <Text style={styles.adminStatNumber}>{locationsCount}</Text>
                <Text style={styles.adminStatLabel}>Geo-Fences</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.adminStatCard}
                onPress={() => navigateToSection("leaves-management")}
                activeOpacity={0.85}
              >
                <View style={[styles.adminStatIcon, { backgroundColor: "#ECFDF5" }]}>
                  <CalendarDays size={22} color="#059669" />
                </View>
                <Text style={styles.adminStatNumber}>{leavesCount}</Text>
                <Text style={styles.adminStatLabel}>Leave Requests</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.adminStatCard}
                onPress={() => navigateToSection("complaints")}
                activeOpacity={0.85}
              >
                <View style={[styles.adminStatIcon, { backgroundColor: "#FFFBEB" }]}>
                  <AlertCircle size={22} color="#D97706" />
                </View>
                <Text style={styles.adminStatNumber}>{complaintsCount}</Text>
                <Text style={styles.adminStatLabel}>Complaints</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          /* ══════════════════════════════════════════════════════════ */
          /* EMPLOYEE VIEW (PUNCH IN/OUT)                              */
          /* ══════════════════════════════════════════════════════════ */
          <>
            {/* Overlapping TODAY Card */}
            <View style={styles.todayCard}>
              <View style={styles.todayHeaderRow}>
                <Text style={styles.todayTitle}>TODAY</Text>
                <View
                  style={[
                    styles.todayStatusPill,
                    isCheckedIn
                      ? styles.todayStatusPillPresent
                      : currentRecord?.check_out
                      ? styles.todayStatusPillDone
                      : styles.todayStatusPillNotIn,
                  ]}
                >
                  <Text
                    style={[
                      styles.todayStatusText,
                      isCheckedIn
                        ? styles.todayStatusTextPresent
                        : currentRecord?.check_out
                        ? styles.todayStatusTextDone
                        : styles.todayStatusTextNotIn,
                    ]}
                  >
                    {isCheckedIn ? "PRESENT" : currentRecord?.check_out ? "COMPLETED" : "NOT IN"}
                  </Text>
                </View>
              </View>

              <View style={styles.todayTimesRow}>
                <View style={styles.todayTimeCol}>
                  <Text style={styles.todayTimeLabel}>In time</Text>
                  <Text style={styles.todayTimeValue}>
                    {currentRecord?.check_in_local
                      ? currentRecord.check_in_local
                      : currentRecord?.check_in
                      ? new Date(currentRecord.check_in).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                      : currentRecord?.check_in_time
                      ? new Date(currentRecord.check_in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                      : "00:00"}
                  </Text>
                </View>

                <View style={styles.todayTimeDivider} />

                <View style={[styles.todayTimeCol, { alignItems: "flex-end" }]}>
                  <Text style={styles.todayTimeLabel}>Out time</Text>
                  <Text style={styles.todayTimeValue}>
                    {currentRecord?.check_out_local
                      ? currentRecord.check_out_local
                      : currentRecord?.check_out
                      ? new Date(currentRecord.check_out).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                      : currentRecord?.check_out_time
                      ? new Date(currentRecord.check_out_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                      : "00:00"}
                  </Text>
                </View>
              </View>

              {/* Action Punch Buttons */}
              <View style={styles.punchActionRow}>
                <TouchableOpacity
                  style={[
                    styles.punchBtn,
                    styles.punchInBtn,
                    (isCheckedIn || punching !== false) && styles.punchBtnMuted,
                  ]}
                  onPress={() => handlePunch("IN")}
                  disabled={isCheckedIn || punching !== false}
                  activeOpacity={0.85}
                >
                  {punching === "IN" ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <LogIn size={18} color={(isCheckedIn || punching !== false) ? "#64748B" : "#FFFFFF"} />
                      <Text
                        style={[
                          styles.punchBtnText,
                          (isCheckedIn || punching !== false) && styles.punchBtnTextMuted,
                        ]}
                      >
                        Check In
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.punchBtn,
                    !isCheckedIn || isCheckedOut || punching !== false
                      ? styles.punchBtnMuted
                      : styles.punchOutBtn,
                  ]}
                  onPress={() => handlePunch("OUT")}
                  disabled={!isCheckedIn || isCheckedOut || punching !== false}
                  activeOpacity={0.85}
                >
                  {punching === "OUT" ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <LogOut
                        size={18}
                        color={!isCheckedIn || isCheckedOut || punching !== false ? "#5C4B44" : "#FFFFFF"}
                      />
                      <Text
                        style={[
                          styles.punchBtnText,
                          (!isCheckedIn || isCheckedOut || punching !== false) && styles.punchBtnTextMuted,
                        ]}
                      >
                        Check Out
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* THIS WEEK Card */}
            <View style={styles.weekCard}>
              <Text style={styles.weekTitle}>THIS WEEK</Text>
              <View style={styles.weekDaysRow}>
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, idx) => {
                  const todayIdx = (currentTime.getDay() + 6) % 7; // Mon=0 ... Sun=6
                  const isToday = idx === todayIdx;
                  return (
                    <View key={day} style={styles.weekDayCol}>
                      <Text style={[styles.weekDayLabel, isToday && styles.weekDayLabelActive]}>
                        {day}
                      </Text>
                      <View
                        style={[
                          styles.weekDayCircle,
                          isToday ? styles.weekDayCircleActive : styles.weekDayCircleDashed,
                        ]}
                      />
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Quick Summary Stats */}
            <View style={styles.summaryGrid}>
              <TouchableOpacity
                style={styles.summaryBox}
                onPress={() => navigateToSection("my-leaves")}
                activeOpacity={0.85}
              >
                <BookOpen size={20} color="#0891B2" />
                <Text style={styles.summaryNum}>{workspace?.leave_balance?.available ?? 12}</Text>
                <Text style={styles.summaryLabel}>Available Leaves</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.summaryBox}
                onPress={() => navigateToSection("employees-attendance")}
                activeOpacity={0.85}
              >
                <CalendarCheck size={20} color="#059669" />
                <Text style={styles.summaryNum}>{workspace?.stats?.present_days ?? "—"}</Text>
                <Text style={styles.summaryLabel}>Present This Month</Text>
              </TouchableOpacity>
            </View>

            {/* Geo-fence Info Alert */}
            <View style={styles.geoNoteBox}>
              <MapPin size={16} color="#DC2626" />
              <Text style={styles.geoNoteText}>
                Attendance is GPS geo-fenced. You must be inside your designated office or project site radius.
              </Text>
            </View>
          </>
        )}
      </ScrollView>

      {/* ── 3. Left-Side Navigation Drawer (Full-height above tab bar) ── */}
      <Modal
        visible={menuVisible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={closeMenu}
      >
        <View style={styles.drawerOverlay}>
          <Reanimated.View
            style={[
              styles.drawerBackdrop,
              backdropAnimatedStyle,
            ]}
          >
            <Pressable style={StyleSheet.absoluteFill} onPress={closeMenu} />
          </Reanimated.View>
          <Reanimated.View
            style={[
              styles.drawerPanel,
              { width: drawerWidth },
              drawerAnimatedStyle,
            ]}
          >
          {/* Dark Brown Top Header */}
          <View style={[styles.drawerHeader, { paddingTop: insets.top + 16 }]}>
            <View style={styles.drawerProfileRow}>
              <View style={styles.drawerAvatar}>
                <Text style={styles.drawerAvatarText}>
                  {(user?.user_name || "U").trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.drawerProfileInfo}>
                <Text style={styles.drawerUserName} numberOfLines={1}>
                  {user?.user_name || "Staff Member"}
                </Text>
                <Text style={styles.drawerUserRole} numberOfLines={1}>
                  {isSuperAdmin ? "Super Admin" : "Employee Portal"}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.drawerCloseBtn}
                onPress={closeMenu}
                activeOpacity={0.7}
              >
                <X size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            {!isSuperAdmin && (
              <View style={styles.drawerMiniStatsRow}>
                <View style={styles.drawerMiniStatCard}>
                  <Text
                    style={[
                      styles.drawerMiniStatValue,
                      { color: isCheckedIn ? "#4ADE80" : "#FCA5A5", fontSize: 15 },
                    ]}
                  >
                    {isCheckedIn ? "Present" : currentRecord?.check_out ? "Completed" : "Not in"}
                  </Text>
                  <Text style={styles.drawerMiniStatLabel}>Today</Text>
                </View>
              </View>
            )}
          </View>

          {/* Warm Off-White Body */}
          <View style={styles.drawerBody}>
            <ScrollView
              contentContainerStyle={styles.drawerScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {visibleMenuItems.map((item, idx) => {
                const Icon = item.icon;
                const isFeatured = idx === 0;
                const itemTitle =
                  item.key === "employees-attendance"
                    ? isSuperAdmin
                      ? "Employees Attendance"
                      : "My Attendance"
                    : item.key === "complaints"
                    ? isSuperAdmin
                      ? "Employee Complaints"
                      : "Raise Complaint"
                    : item.title;
                const itemSubtitle =
                  item.key === "employees-attendance"
                    ? isSuperAdmin
                      ? "Realtime staff presence"
                      : "Records by date & month"
                    : item.key === "apply-leave"
                    ? "Submit for approval"
                    : item.key === "my-leaves"
                    ? "Balances & status"
                    : item.key === "complaints"
                    ? isSuperAdmin
                      ? "Track & resolve grievances"
                      : "Grievances & requests"
                    : item.subtitle;

                return (
                  <TouchableOpacity
                    key={item.key}
                    style={isFeatured ? styles.drawerCardFeatured : styles.drawerCardLight}
                    onPress={() => navigateToSection(item.key)}
                    activeOpacity={0.75}
                  >
                    <View
                      style={[
                        styles.drawerMenuIconBox,
                        isFeatured
                          ? { backgroundColor: "#FDE078" }
                          : { backgroundColor: "#F3EFEA" },
                      ]}
                    >
                      <Icon
                        size={20}
                        color={isFeatured ? "#3D2E28" : "#4B3A34"}
                        strokeWidth={2}
                      />
                    </View>

                    <View style={styles.menuItemContent}>
                      <Text
                        style={isFeatured ? styles.drawerTitleFeatured : styles.drawerTitleLight}
                      >
                        {itemTitle}
                      </Text>
                      <Text
                        style={isFeatured ? styles.drawerSubFeatured : styles.drawerSubLight}
                        numberOfLines={1}
                      >
                        {itemSubtitle}
                      </Text>
                    </View>

                    <ChevronRight
                      size={17}
                      color={isFeatured ? "rgba(255,255,255,0.8)" : "#64748B"}
                      strokeWidth={2}
                    />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={[styles.drawerFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <TouchableOpacity
                style={styles.drawerLogoutBtn}
                onPress={() => {
                  closeMenu();
                  setTimeout(async () => {
                    await logout();
                    cacheAuthToken(null);
                    router.replace("/auth/login" as any);
                  }, 180);
                }}
                activeOpacity={0.75}
              >
                <LogOut size={16} color="#B91C1C" />
                <Text style={styles.drawerLogoutText}>Log out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Reanimated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F6F3EE" },
  drawerOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: "row",
  },
  drawerBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  drawerPanel: {
    height: "100%",
    backgroundColor: "#362822",
    borderTopRightRadius: 0,
    borderBottomRightRadius: 0,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 6, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 20,
    elevation: 20,
  },
  drawerHeader: {
    backgroundColor: "#362822",
    paddingHorizontal: 18,
    paddingBottom: 18,
    gap: 16,
  },
  drawerMiniStatsRow: {
    flexDirection: "row",
    gap: 10,
  },
  drawerMiniStatCard: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 2,
  },
  drawerMiniStatValue: {
    fontSize: 16,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  drawerMiniStatLabel: {
    fontSize: 11,
    color: "rgba(255, 255, 255, 0.65)",
  },
  drawerBody: {
    flex: 1,
    backgroundColor: "#FAF7F2",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 18,
  },
  drawerCardFeatured: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#4B3A34",
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  drawerCardLight: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: "#EFECE6",
  },
  drawerTitleFeatured: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 2,
  },
  drawerSubFeatured: {
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.72)",
  },
  drawerTitleLight: {
    fontSize: 15,
    fontWeight: "700",
    color: "#1E293B",
    marginBottom: 2,
  },
  drawerSubLight: {
    fontSize: 12,
    color: "#64748B",
  },
  drawerLeaveBadge: {
    backgroundColor: "#FDE078",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  drawerLeaveBadgeText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#3D2E28",
  },
  drawerFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  drawerLogoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 999,
    paddingVertical: 12,
  },
  drawerLogoutText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#B91C1C",
  },
  drawerHeaderTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  drawerBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  drawerBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#FDE68A",
    letterSpacing: 0.8,
  },
  drawerCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  drawerProfileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  drawerAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F4A261",
    alignItems: "center",
    justifyContent: "center",
  },
  drawerAvatarText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#2D211D",
  },
  drawerProfileInfo: {
    flex: 1,
  },
  drawerUserName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 2,
  },
  drawerUserRole: {
    fontSize: 12,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.72)",
  },
  drawerSectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 12,
  },
  drawerSectionLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#C8A88A",
    letterSpacing: 0.9,
  },
  drawerSectionLine: {
    flex: 1,
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
  },
  drawerScrollContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  drawerMenuCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    borderRadius: 16,
    padding: 14,
    gap: 14,
  },
  drawerMenuIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  drawerMenuTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 3,
  },
  drawerMenuSubtitle: {
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.68)",
    lineHeight: 16,
  },
  drawerChevronWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Hero Banner ──
  heroBanner: {
    backgroundColor: "#4B3A34",
    paddingBottom: 20,
    paddingHorizontal: 18,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: "#4B3A34",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 8,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  menuHeaderBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCenterBlock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 0.4,
  },
  headerSub: {
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.75)",
    fontWeight: "500",
  },

  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 14,
  },

  // Role Badge
  roleBadge: {
    alignSelf: "flex-start",
    borderRadius: 50,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  roleBadgeAdmin: { backgroundColor: "#FFF5ED", borderWidth: 1, borderColor: "#F4A261" },
  roleBadgeUser: { backgroundColor: "#EFF6FF", borderWidth: 1, borderColor: "#93C5FD" },
  roleBadgeText: { fontSize: 12, fontWeight: "700" },
  roleBadgeTextAdmin: { color: "#9A3412" },
  roleBadgeTextUser: { color: "#1E40AF" },

  // Clock Card
  clockCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: 22,
    paddingHorizontal: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
    gap: 6,
  },
  clockIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#FFF8EE",
    borderWidth: 1,
    borderColor: "#FDE68A",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  liveClockText: {
    fontSize: 26,
    fontWeight: "900",
    color: "#0F172A",
    letterSpacing: 1,
  },
  liveDateText: {
    fontSize: 13,
    color: "#64748B",
    fontWeight: "500",
  },

  // Super Admin Overview
  sectionHeading: {
    fontSize: 11,
    fontWeight: "800",
    color: "#94A3B8",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  adminGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  adminStatCard: {
    width: (SCREEN_WIDTH - 32 - 12) / 2,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 6,
    shadowColor: "#64748B",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  adminStatIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  adminStatNumber: {
    fontSize: 24,
    fontWeight: "900",
    color: "#0F172A",
  },
  adminStatLabel: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "600",
  },
  menuPromptBanner: {
    backgroundColor: "#4B3A34",
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 4,
    shadowColor: "#4B3A34",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },
  menuPromptIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  menuPromptTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  menuPromptSub: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 11,
  },

  heroBannerEmployee: {
    paddingBottom: 68,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroLeftGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerTitleBlock: {
    gap: 1,
  },
  heroRolePill: {
    backgroundColor: "#FDE078",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  heroRolePillAdmin: {
    backgroundColor: "rgba(255, 255, 255, 0.16)",
  },
  heroRolePillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#3D2E28",
  },
  heroRolePillTextAdmin: {
    color: "#FFFFFF",
  },
  heroClockBlock: {
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  heroClockRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  heroClockMain: {
    fontSize: 40,
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: -0.5,
    fontVariant: ["tabular-nums"],
  },
  heroClockMeridiem: {
    fontSize: 18,
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.85)",
  },
  heroDateText: {
    fontSize: 13,
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.78)",
    marginTop: 4,
  },
  scrollContentEmployee: {
    paddingTop: 0,
    overflow: "visible",
  },
  todayCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    padding: 20,
    marginTop: -44,
    borderWidth: 1,
    borderColor: "rgba(226, 232, 240, 0.8)",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 18,
    elevation: 6,
    gap: 18,
  },
  todayHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  todayTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 1,
  },
  todayStatusPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  todayStatusPillNotIn: {
    backgroundColor: "#FEE2E2",
  },
  todayStatusPillPresent: {
    backgroundColor: "#DCFCE7",
  },
  todayStatusPillDone: {
    backgroundColor: "#E0E7FF",
  },
  todayStatusText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.5,
  },
  todayStatusTextNotIn: {
    color: "#B91C1C",
  },
  todayStatusTextPresent: {
    color: "#15803D",
  },
  todayStatusTextDone: {
    color: "#3730A3",
  },
  todayTimesRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  todayTimeCol: {
    gap: 4,
  },
  todayTimeLabel: {
    fontSize: 12,
    fontWeight: "500",
    color: "#64748B",
  },
  todayTimeValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1E293B",
    fontVariant: ["tabular-nums"],
  },
  todayTimeDivider: {
    flex: 1,
    height: 1,
    backgroundColor: "#E2E8F0",
    marginHorizontal: 20,
    marginTop: 14,
  },
  punchBtnMuted: {
    backgroundColor: "#F1ECE6",
    shadowOpacity: 0,
    elevation: 0,
  },
  punchBtnTextMuted: {
    color: "#5C4B44",
  },
  weekCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(226, 232, 240, 0.8)",
    gap: 14,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  weekTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748B",
    letterSpacing: 1,
  },
  weekDaysRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  weekDayCol: {
    alignItems: "center",
    gap: 8,
  },
  weekDayLabel: {
    fontSize: 12,
    fontWeight: "500",
    color: "#64748B",
  },
  weekDayLabelActive: {
    color: "#3D2E28",
    fontWeight: "700",
  },
  weekDayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  weekDayCircleActive: {
    backgroundColor: "#FDE078",
    borderWidth: 2,
    borderColor: "#3D2E28",
  },
  weekDayCircleDashed: {
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    borderStyle: "dashed",
  },
  // Employee Punch Card
  punchCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 16,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
  },
  punchCardTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748B",
    letterSpacing: 0.9,
  },
  punchStatusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#F8FAFC",
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: "#F1F5F9",
  },
  punchStatusBox: { alignItems: "center", flex: 1, gap: 4 },
  punchStatusLabel: { fontSize: 10, fontWeight: "700", color: "#94A3B8", letterSpacing: 0.5 },
  punchStatusValue: { fontSize: 14, fontWeight: "800", color: "#0F172A" },
  punchActionRow: { flexDirection: "row", gap: 12 },
  punchBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 2,
  },
  punchInBtn: { backgroundColor: "#059669" },
  punchOutBtn: { backgroundColor: "#DC2626" },
  punchBtnDisabled: { opacity: 0.4 },
  punchBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },

  // Summary Grid
  summaryGrid: { flexDirection: "row", gap: 12 },
  summaryBox: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 6,
  },
  summaryNum: { fontSize: 20, fontWeight: "900", color: "#0F172A" },
  summaryLabel: { fontSize: 11, color: "#64748B", fontWeight: "600" },

  // Geo Note
  geoNoteBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FEF2F2",
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  geoNoteText: { flex: 1, fontSize: 11, color: "#991B1B", lineHeight: 16 },

  // ── Bottom Sheet Modal Styling ──
  sheetBackground: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 24,
  },
  sheetHandleIndicator: {
    backgroundColor: "#CBD5E1",
    width: 44,
    height: 5,
    borderRadius: 3,
  },
  sheetHeaderContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#F1F5F9",
  },
  sheetHeaderLeft: {
    flex: 1,
    gap: 3,
  },
  sheetBadgePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#FFF8EE",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 20,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderColor: "#FDE68A",
    marginBottom: 2,
  },
  sheetBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#C2410C",
    letterSpacing: 0.6,
  },
  sheetMainTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0F172A",
  },
  sheetMainSubtitle: {
    fontSize: 12,
    color: "#64748B",
    fontWeight: "500",
  },
  sheetCloseCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetScrollContent: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 12,
    minHeight: 300,
  },
  menuItemCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1.2,
    borderColor: "#E2E8F0",
    shadowColor: "#64748B",
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  menuItemIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.03)",
  },
  menuItemContent: {
    flex: 1,
    gap: 2,
  },
  menuItemTitle: {
    fontSize: 15,
    fontWeight: "800",
    color: "#0F172A",
    letterSpacing: 0.1,
  },
  menuItemSubtitle: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 16,
  },
  chevronWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#F8FAFC",
    alignItems: "center",
    justifyContent: "center",
  },
});
