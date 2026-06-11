import { MainLayout } from "@/components/MainLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";
import { 
  Send, 
  FileStack, 
  TestTube, 
  BarChart3, 
  FileText, 
  TrendingUp, 
  CreditCard, 
  Bell, 
  ScrollText, 
  Settings,
  Construction,
  Activity,
  UsersRound,
  FileBarChart,
  LineChart,
  Layers,
  AppWindow,
  MonitorSmartphone,
  Headphones
} from "lucide-react";

const pageConfig: Record<string, { icon: typeof Send; titleKey: string }> = {
  "send-sms": { icon: Send, titleKey: "sendSms" },
  "bulk-sms": { icon: FileStack, titleKey: "bulkSms" },
  "sms-test": { icon: TestTube, titleKey: "smsTest" },
  "statistics": { icon: BarChart3, titleKey: "statistics" },
  "reports": { icon: FileText, titleKey: "reports" },
  "profit-analysis": { icon: TrendingUp, titleKey: "profitAnalysis" },
  "credit-billing": { icon: CreditCard, titleKey: "creditBilling" },
  "notifications": { icon: Bell, titleKey: "notifications" },
  "logs": { icon: ScrollText, titleKey: "logs" },
  "settings": { icon: Settings, titleKey: "settings" },
  "my-activity": { icon: Activity, titleKey: "myActivity" },
  "users-activity": { icon: UsersRound, titleKey: "usersActivity" },
  "sms-cdr": { icon: FileBarChart, titleKey: "smsCdr" },
  "sms-stats": { icon: LineChart, titleKey: "smsStats" },
  "range-stats": { icon: Layers, titleKey: "rangeStats" },
  "current-programs": { icon: AppWindow, titleKey: "currentPrograms" },
  "current-websites": { icon: MonitorSmartphone, titleKey: "currentWebsites" },
  "support": { icon: Headphones, titleKey: "technicalSupport" },
};

interface PlaceholderPageProps {
  pageKey: string;
}

export default function PlaceholderPage({ pageKey }: PlaceholderPageProps) {
  const { t } = useLanguage();
  const config = pageConfig[pageKey] || { icon: Construction, titleKey: pageKey };
  const Icon = config.icon;

  return (
    <MainLayout>
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="w-full max-w-md text-center">
          <CardHeader>
            <div className="flex justify-center mb-4">
              <div className="p-4 rounded-full bg-primary/10">
                <Icon className="h-12 w-12 text-primary" />
              </div>
            </div>
            <CardTitle className="text-2xl">{t(config.titleKey)}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-center gap-2 text-muted-foreground">
              <Construction className="h-5 w-5" />
              <p>Coming Soon</p>
            </div>
            <p className="text-sm text-muted-foreground mt-2">
              This feature is under development
            </p>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}

export function SendSmsPage() {
  return <PlaceholderPage pageKey="send-sms" />;
}

export function BulkSmsPage() {
  return <PlaceholderPage pageKey="bulk-sms" />;
}

export function SmsTestPage() {
  return <PlaceholderPage pageKey="sms-test" />;
}

export function StatisticsPage() {
  return <PlaceholderPage pageKey="statistics" />;
}

export function ReportsPage() {
  return <PlaceholderPage pageKey="reports" />;
}

export function ProfitAnalysisPage() {
  return <PlaceholderPage pageKey="profit-analysis" />;
}

export function CreditBillingPage() {
  return <PlaceholderPage pageKey="credit-billing" />;
}

export function NotificationsPage() {
  return <PlaceholderPage pageKey="notifications" />;
}

export function LogsPage() {
  return <PlaceholderPage pageKey="logs" />;
}

export function SettingsPage() {
  return <PlaceholderPage pageKey="settings" />;
}

export function MyActivityPage() {
  return <PlaceholderPage pageKey="my-activity" />;
}

export function UsersActivityPage() {
  return <PlaceholderPage pageKey="users-activity" />;
}

export function SmsCdrPage() {
  return <PlaceholderPage pageKey="sms-cdr" />;
}

export function SmsStatsPage() {
  return <PlaceholderPage pageKey="sms-stats" />;
}

export function RangeStatsPage() {
  return <PlaceholderPage pageKey="range-stats" />;
}

export function CurrentProgramsPage() {
  return <PlaceholderPage pageKey="current-programs" />;
}

export function CurrentWebsitesPage() {
  return <PlaceholderPage pageKey="current-websites" />;
}

export function TechnicalSupportPage() {
  return <PlaceholderPage pageKey="support" />;
}
