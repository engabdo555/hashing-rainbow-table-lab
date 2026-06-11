import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { ThemeToggle } from "@/components/ThemeToggle";
import { loginSchema, type Login } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { User, Lock, Loader2, AlertTriangle, Timer, Shield } from "lucide-react";
import { SiFacebook, SiWhatsapp, SiTelegram } from "react-icons/si";

const DEFAULT_BG = "/login-bg.png";

/* ─── Welcome Music (warm piano chime melody) ─────────── */
function playWelcomeMusic() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();

    const playNote = (freq: number, startT: number, dur: number, vol = 0.18, type: OscillatorType = "sine") => {
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      osc.connect(gain); gain.connect(comp); comp.connect(ctx.destination);
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, ctx.currentTime + startT);
      gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + startT + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + startT + dur);
      osc.start(ctx.currentTime + startT);
      osc.stop(ctx.currentTime + startT + dur + 0.05);
    };

    // Warm greeting melody — major pentatonic, uplifting
    const melody = [
      [523.25, 0.00, 0.55],   // C5
      [659.25, 0.28, 0.45],   // E5
      [783.99, 0.52, 0.45],   // G5
      [880.00, 0.76, 0.55],   // A5
      [1046.5, 1.02, 0.80],   // C6  ← top note
      [880.00, 1.58, 0.45],   // A5
      [783.99, 1.82, 0.45],   // G5
      [1046.5, 2.10, 1.20],   // C6  ← final hold
    ];
    // Bass harmony
    const bass = [
      [130.81, 0.00, 1.2],    // C3
      [164.81, 1.00, 1.2],    // E3
      [196.00, 2.00, 1.4],    // G3
    ];
    // Sparkle high notes
    const sparkle = [
      [2093.0, 0.54, 0.25, 0.07],
      [2349.3, 1.04, 0.25, 0.06],
      [2637.0, 1.58, 0.30, 0.07],
      [2093.0, 2.12, 0.50, 0.08],
    ];

    melody.forEach(([f, t, d]) => playNote(f, t, d, 0.17, "sine"));
    bass.forEach(([f, t, d])   => playNote(f, t, d, 0.09, "triangle"));
    sparkle.forEach(([f, t, d, v]) => playNote(f, t, d, v, "sine"));
  } catch (_) {}
}

/* ─── Persistent SMS counter (localStorage) ────────────── */
function getAndIncrementSmsCount(): number {
  try {
    const stored = localStorage.getItem("mgs_total_sms_sent");
    const base   = stored ? parseInt(stored, 10) : 13000;
    const inc    = Math.floor(Math.random() * 280) + 60;
    const next   = base + inc;
    localStorage.setItem("mgs_total_sms_sent", String(next));
    return next;
  } catch { return 13000; }
}

/* ─── Streaming SMS notifications ──────────────────────── */
const SMS_FEED = [
  { from: "+20 100 123 4567", text: "تم إرسال 1,240 رسالة بنجاح", color: "#22c55e" },
  { from: "+44 7911 123456",  text: "SMS delivered to 3,500 recipients", color: "#0ea5e9" },
  { from: "+966 50 123 4567", text: "رصيدك الحالي: $450.00", color: "#f59e0b" },
  { from: "+1 555 0123",      text: "New batch dispatched — 2,800 msgs", color: "#a855f7" },
  { from: "+49 151 12345678", text: "Gateway SMPP connected — active", color: "#06b6d4" },
  { from: "+971 50 123 4567", text: "تقرير الإرسال: 98.7% تسليم ناجح", color: "#22c55e" },
  { from: "+33 6 12 34 56 78",text: "Billing cycle complete — invoice ready", color: "#f472b6" },
  { from: "+90 532 123 4567", text: "API token refreshed — secure", color: "#8b5cf6" },
];

/* ─── Professional icon (no emoji) ──────────────────────── */
function MGSIcon({ size = 36, radius = 11 }: { size?: number; radius?: number }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: radius, flexShrink: 0,
      background: "linear-gradient(135deg,#0057b8 0%,#0ea5e9 55%,#38bdf8 100%)",
      boxShadow: "0 4px 14px rgba(14,165,233,0.45), inset 0 1px 0 rgba(255,255,255,0.25)",
      display: "flex", alignItems: "center", justifyContent: "center",
      position: "relative", overflow: "hidden",
    }}>
      <span style={{
        color: "white", fontWeight: 900, fontSize: size * 0.38,
        fontFamily: "'SF Pro Display','Helvetica Neue',Arial,sans-serif",
        letterSpacing: "-0.04em", lineHeight: 1,
        textShadow: "0 1px 4px rgba(0,0,0,0.3)",
      }}>T</span>
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "50%", background: "rgba(255,255,255,0.1)", borderRadius: `${radius}px ${radius}px 0 0` }} />
    </div>
  );
}

/* ─── Login Page ─────────────────────────────────────── */
export default function LoginPage() {
  const { t, isRTL } = useLanguage();
  const { setUser } = useAuth();
  const [, setLocation] = useLocation();

  const [loginError, setLoginError]         = useState("");
  const [shakeKey, setShakeKey]             = useState(0);
  
  // CAPTCHA State
  const [num1, setNum1] = useState(0);
  const [num2, setNum2] = useState(0);
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaError, setCaptchaError] = useState("");

  const pendingUserRef = useRef<any>(null);

  const [workingHoursInfo, setWorkingHoursInfo] = useState<{
    activeFrom: string; activeTo: string; remainingSeconds: number;
  } | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { data: platformInfo } = useQuery<Record<string, string>>({
    queryKey: ["/api/platform-info"],
  });

  useEffect(() => {
    setNum1(Math.floor(Math.random() * 10) + 1);
    setNum2(Math.floor(Math.random() * 10) + 1);
  }, []);

  useEffect(() => {
    if (!workingHoursInfo?.remainingSeconds) return;
    countdownRef.current = setInterval(() => {
      setWorkingHoursInfo(prev => {
        if (!prev || prev.remainingSeconds <= 1) { clearInterval(countdownRef.current!); return null; }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => clearInterval(countdownRef.current!);
  }, [workingHoursInfo?.activeFrom]);

  const form = useForm<Login>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  const getErrorMessage = (error: any): string => {
    const code    = error?.code;
    const apiData = error?.apiData;
    const status  = error?.status;
    if (status === 429)                        return isRTL ? "محاولات كثيرة جداً. يرجى المحاولة بعد 15 دقيقة." : "Too many attempts. Please try again after 15 minutes.";
    if (code === "username_not_found")         return isRTL ? "اسم المستخدم غير صحيح." : "Username is incorrect.";
    if (code === "invalid_password")           return isRTL ? "كلمة المرور غير صحيحة." : "Password is incorrect.";
    if (code === "account_disabled")           return isRTL ? "هذا الحساب معطل." : "This account is disabled.";
    if (apiData?.message === "outside_working_hours") return "";
    if (apiData?.message === "Account expired") return isRTL ? "هذا الحساب منتهي الصلاحية." : "This account has expired.";
    const msg = error?.message || "";
    if (msg.includes("Account expired"))       return isRTL ? "هذا الحساب منتهي الصلاحية." : "This account has expired.";
    return isRTL ? "فشل تسجيل الدخول. يرجى المحاولة مرة أخرى." : "Login failed. Please try again.";
  };

  const loginMutation = useMutation({
    mutationFn: async (data: Login) => {
      const res = await apiRequest("POST", "/api/auth/login", data);
      return res.json();
    },
    onSuccess: (data) => {
      pendingUserRef.current = data.user;
      handleWelcomeDone();
    },
    onError: (error: any) => {
      const apiData = error?.apiData;
      if (apiData?.message === "outside_working_hours") {
        setWorkingHoursInfo({ activeFrom: apiData.activeFrom, activeTo: apiData.activeTo, remainingSeconds: apiData.totalRemainingSeconds });
        setLoginError("");
        return;
      }
      setWorkingHoursInfo(null);
      setLoginError(getErrorMessage(error));
      setShakeKey(k => k + 1);
    },
  });

  const handleWelcomeDone = () => {
    const u = pendingUserRef.current;
    if (u) {
      setUser(u);
      setLocation(u.role === "tester" ? "/tester-dashboard" : "/dashboard");
    }
  };

  const regenerateCaptcha = () => {
    setNum1(Math.floor(Math.random() * 10) + 1);
    setNum2(Math.floor(Math.random() * 10) + 1);
    setCaptchaAnswer("");
  };

  const onSubmit = (data: Login) => {
    setLoginError("");
    setCaptchaError("");
    setWorkingHoursInfo(null);

    if (parseInt(captchaAnswer) !== num1 + num2) {
      setCaptchaError(isRTL ? "الإجابة الرياضية غير صحيحة" : "Incorrect math answer");
      setShakeKey(k => k + 1);
      regenerateCaptcha();
      return;
    }

    loginMutation.mutate(data);
  };

  const formatTime = (s: number) => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return [h > 0 ? String(h).padStart(2, "0") : null, String(m).padStart(2, "0"), String(sec).padStart(2, "0")]
      .filter(Boolean).join(":");
  };

  return (
    <div 
      className="min-h-screen w-full flex items-center justify-center p-4 relative" 
      dir={isRTL ? "rtl" : "ltr"}
      style={{
        background: "radial-gradient(ellipse at bottom, #1e293b 0%, #020617 100%)"
      }}
    >
      <div 
        key={shakeKey}
        className={`w-full max-w-[400px] p-8 md:p-10 flex flex-col items-center relative z-10 ${shakeKey > 0 ? 'animate-shake' : ''}`}
        style={{
          background: "#cbd0c7", // Dusty greyish beige matching the screenshot
          borderRadius: "16px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
        }}
      >
        {/* Logo */}
        <div className="mb-6 flex justify-center w-full">
          <img 
            src={platformInfo?.logoImage || "/tiger-logo.png"} 
            alt="Logo" 
            className="max-h-24 w-auto object-contain drop-shadow-md" 
          />
        </div>

        {/* Headings */}
        <h1 className="text-[20px] font-bold text-[#1f2937] mb-2 tracking-tight">
          {isRTL ? "مرحباً بك!" : "Welcome back!"}
        </h1>
        <p className="text-[#374151] text-sm font-semibold mb-8">
          {isRTL ? "يرجى تسجيل الدخول للمتابعة." : "Please sign in to continue."}
        </p>

        {/* Working Hours / Errors */}
        {workingHoursInfo && (
          <div className="w-full bg-orange-100 border border-orange-300 text-orange-800 rounded-lg p-3 mb-4 text-center text-xs shadow-sm">
            <Timer className="w-4 h-4 inline-block mr-1 mb-0.5" />
            <span className="font-bold">{isRTL ? "خارج ساعات العمل" : "Outside Working Hours"}</span><br/>
            {isRTL ? "الوقت المتبقي: " : "Time remaining: "} <b>{formatTime(workingHoursInfo.remainingSeconds)}</b>
          </div>
        )}

        {(loginError || captchaError) && (
          <div className="w-full bg-red-100 border border-red-300 text-red-700 rounded-lg p-3 mb-4 text-center text-sm shadow-sm flex items-center justify-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{loginError || captchaError}</span>
          </div>
        )}

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-4">
            
            {/* Username Input */}
            <FormField control={form.control} name="username" render={({ field }) => (
              <FormItem>
                <FormControl>
                  <div className="relative flex items-center">
                    <User className="absolute left-4 text-[#718096] w-4 h-4 z-10" />
                    <Input
                      {...field}
                      placeholder={isRTL ? "اسم المستخدم" : "Username"}
                      className="w-full h-[46px] pl-11 pr-4 rounded-full border-none shadow-sm text-[#2d3748] placeholder:text-[#a0aec0] text-sm focus-visible:ring-2 focus-visible:ring-black/10 focus-visible:ring-offset-0 transition-shadow"
                      style={{ background: "#e2e8f0" }}
                    />
                  </div>
                </FormControl>
              </FormItem>
            )} />

            {/* Password Input */}
            <FormField control={form.control} name="password" render={({ field }) => (
              <FormItem>
                <FormControl>
                  <div className="relative flex items-center">
                    <Lock className="absolute left-4 text-[#718096] w-4 h-4 z-10" />
                    <Input
                      {...field}
                      type="password"
                      placeholder={isRTL ? "كلمة المرور" : "Password"}
                      className="w-full h-[46px] pl-11 pr-4 rounded-full border-none shadow-sm text-[#2d3748] placeholder:text-[#a0aec0] text-sm focus-visible:ring-2 focus-visible:ring-black/10 focus-visible:ring-offset-0 transition-shadow"
                      style={{ background: "#e2e8f0" }}
                    />
                  </div>
                </FormControl>
              </FormItem>
            )} />

            {/* Math Captcha */}
            <div className="flex items-center gap-2 pt-2 pb-1 justify-start w-full pl-2">
              <span className="text-[#e2e8f0]" style={{ color: "transparent", userSelect: "none" }}>{/* Padding for alignment if needed, but flex handles it */}</span>
              <span className="text-[#4a5568] text-[15px] font-bold tracking-tight">
                {isRTL ? `ما هو ${num1} + ${num2} = ؟` : `What is ${num1} + ${num2} = ?`}
              </span>
              <Input 
                value={captchaAnswer}
                onChange={(e) => setCaptchaAnswer(e.target.value)}
                type="number"
                className="w-[70px] h-[34px] rounded-md border border-[#a0aec0] bg-white text-center text-sm font-bold shadow-sm focus-visible:ring-2 focus-visible:ring-black/10 px-1 ml-2"
                placeholder="Answer"
              />
            </div>

            {/* Submit Button */}
            <Button
              type="submit"
              disabled={loginMutation.isPending}
              className="w-full h-[48px] rounded-full text-white font-bold tracking-wide text-[15px] shadow-md hover:shadow-lg transition-all hover:-translate-y-0.5 active:translate-y-0 mt-2"
              style={{
                background: loginMutation.isPending ? "#a0aec0" : "#4ade80", // Green matching screenshot
              }}
            >
              {loginMutation.isPending ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isRTL ? "جارٍ الدخول..." : "PLEASE WAIT..."}</span>
                </div>
              ) : (
                isRTL ? "تسجيل الدخول" : "LOGIN"
              )}
            </Button>

          </form>
        </Form>

        <style>{`
          @keyframes animate-shake {
            0%,100%{ transform:translateX(0); }
            20%{ transform:translateX(-6px); }
            40%{ transform:translateX(6px); }
            60%{ transform:translateX(-4px); }
            80%{ transform:translateX(4px); }
          }
          .animate-shake { animation: animate-shake 0.45s ease both; }
        `}</style>
      </div>
    </div>
  );
}
