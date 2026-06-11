import { Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/Login";
import RegisterPage from "@/pages/Register";
import DashboardPage from "@/pages/Dashboard";
import NumbersPage from "@/pages/Numbers";
import RequestNumbersPage from "@/pages/RequestNumbers";
import IncomingMessagesPage from "@/pages/IncomingMessages";
import UsersPage from "@/pages/Users";
import AdminDashboard from "@/pages/AdminDashboard";
import AdminCountries from "@/pages/AdminCountries";
import AdminApiIntegration from "@/pages/AdminApiIntegration";
import AdminApiKeys from "@/pages/AdminApiKeys";
import AdminActivationCodes from "@/pages/AdminActivationCodes";
import AdminMyNumbers from "@/pages/AdminMyNumbers";
import AdminSmsRanges from "@/pages/AdminSmsRanges";
import AdminAgentRequests from "@/pages/AdminAgentRequests";
import {
  SendSmsPage,
  NotificationsPage,
  LogsPage,
  RangeStatsPage,
} from "@/pages/PlaceholderPage";
import MyActivityPage from "@/pages/MyActivityPage";
import UsersActivityPage from "@/pages/UsersActivityPage";
import ReportsPage from "@/pages/ReportsPage";
import SmsStatsPage from "@/pages/SmsStatsPage";
import StatisticsPage from "@/pages/StatisticsPage";
import CreditBillingPage from "@/pages/CreditBillingPage";
import CurrentProgramsPage from "@/pages/CurrentProgramsPage";
import CurrentWebsitesPage from "@/pages/CurrentWebsitesPage";
import AdminNewsManagement from "@/pages/AdminNewsManagement";
import AdminAnnouncements from "@/pages/AdminAnnouncements";
import SmsTestPage from "@/pages/SmsTestPage";
import SmsCdrPage from "@/pages/SmsCdrPage";
import ClientsPage from "@/pages/Clients";
import TechnicalSupportPage from "@/pages/TechnicalSupportPage";
import AdminSupportConversations from "@/pages/AdminSupportConversations";
import MyProfilePage from "@/pages/MyProfilePage";
import ApiManagementPage from "@/pages/ApiManagementPage";
import TelegramBotSettingsPage from "@/pages/TelegramBotSettingsPage";
import AgentNumberRequests from "@/pages/AgentNumberRequests";
import TransactionHistoryPage from "@/pages/TransactionHistoryPage";
import SmppProvidersPage from "@/pages/SmppProvidersPage";
import SmppGatewayPage from "@/pages/SmppGatewayPage";
import PlatformInfoPage from "@/pages/PlatformInfoPage";
import TesterDashboard from "@/pages/TesterDashboard";
import HttpConnectionPage from "@/pages/HttpConnectionPage";
import HttpForwardingPage from "@/pages/admin/HttpForwardingPage";
import AdminHttpPage from "@/pages/admin/AdminHttpPage";
import AdminApiConnectionsPage from "@/pages/AdminApiConnectionsPage";
import AdminHttpIncomingPage from "@/pages/AdminHttpIncomingPage";
import AdminDlrMessagesPage from "@/pages/AdminDlrMessagesPage";
import AdminIncomingMessagesPage from "@/pages/AdminIncomingMessagesPage";
import TimeSettingPage from "@/pages/TimeSettingPage";
import SystemAccountsPage from "@/pages/SystemAccountsPage";
import ClientMyNumbers from "@/pages/ClientMyNumbers";
import AgentSmsNumbers from "@/pages/AgentSmsNumbers";
import AgentSmsRanges from "@/pages/AgentSmsRanges";
import ExternalDatabasePage from "@/pages/ExternalDatabasePage";
import AgentWithdrawPayments from "@/pages/AgentWithdrawPayments";
import AdminWithdrawPayments from "@/pages/AdminWithdrawPayments";
import AgentLatestSources from "@/pages/AgentLatestSources";
import AdminLatestSources from "@/pages/AdminLatestSources";
import AgentDashboardPage from "@/pages/AgentDashboardPage";

import DataCenter from "@/pages/DataCenter";

const CLIENT_ALLOWED_PATHS = ["/dashboard", "/my-numbers", "/incoming-messages", "/sms-cdr", "/sms-test", "/my-profile"];
const TESTER_ALLOWED_PATHS = ["/sms-test", "/tester-dashboard"];
const SUB_ADMIN_ALLOWED_PATHS = ["/admin/support-conversations", "/admin/agent-requests", "/agent/sms-ranges", "/sms-stats", "/reports"];

function ProtectedRoute({ component: Component }: { component: () => JSX.Element }) {
  const { isAuthenticated, isClient, isTester, isSubAdmin } = useAuth();
  const [location] = useLocation();
  
  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }

  if (isTester && !TESTER_ALLOWED_PATHS.includes(location)) {
    return <Redirect to="/sms-test" />;
  }

  if (isSubAdmin && !SUB_ADMIN_ALLOWED_PATHS.includes(location)) {
    return <Redirect to="/admin/support-conversations" />;
  }

  if (isClient && !CLIENT_ALLOWED_PATHS.includes(location)) {
    return <Redirect to="/dashboard" />;
  }
  
  return <Component />;
}

function PublicRoute({ component: Component }: { component: () => JSX.Element }) {
  const { isAuthenticated, isTester, isSubAdmin } = useAuth();
  
  if (isAuthenticated) {
    if (isTester) return <Redirect to="/sms-test" />;
    if (isSubAdmin) return <Redirect to="/admin/support-conversations" />;
    return <Redirect to="/dashboard" />;
  }
  
  return <Component />;
}

function ClientMyNumbersRoute() {
  const { isClient } = useAuth();
  if (isClient) return <ClientMyNumbers />;
  return <AdminMyNumbers />;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <PublicRoute component={LoginPage} />
      </Route>
      <Route path="/login">
        <PublicRoute component={LoginPage} />
      </Route>
      <Route path="/register">
        <PublicRoute component={RegisterPage} />
      </Route>
      <Route path="/dashboard">
        <ProtectedRoute component={DashboardPage} />
      </Route>
      <Route path="/numbers">
        <ProtectedRoute component={NumbersPage} />
      </Route>
      <Route path="/request-numbers">
        <ProtectedRoute component={RequestNumbersPage} />
      </Route>
      <Route path="/incoming-messages">
        <ProtectedRoute component={IncomingMessagesPage} />
      </Route>
      <Route path="/users">
        <ProtectedRoute component={UsersPage} />
      </Route>
      <Route path="/admin">
        <ProtectedRoute component={AdminDashboard} />
      </Route>
      <Route path="/admin/countries">
        <ProtectedRoute component={AdminCountries} />
      </Route>
      <Route path="/admin/api-integration">
        <ProtectedRoute component={AdminApiIntegration} />
      </Route>
      <Route path="/admin/api-keys">
        <ProtectedRoute component={AdminApiKeys} />
      </Route>
      <Route path="/admin/activation-codes">
        <ProtectedRoute component={AdminActivationCodes} />
      </Route>
      <Route path="/admin/my-numbers">
        <ProtectedRoute component={AdminMyNumbers} />
      </Route>
      <Route path="/my-numbers">
        <ProtectedRoute component={ClientMyNumbersRoute} />
      </Route>
      <Route path="/agent/sms-numbers">
        <ProtectedRoute component={AgentSmsNumbers} />
      </Route>
      <Route path="/agent/sms-ranges">
        <ProtectedRoute component={AgentSmsRanges} />
      </Route>
      <Route path="/agent/withdraw-payments">
        <ProtectedRoute component={AgentWithdrawPayments} />
      </Route>
      <Route path="/admin/withdraw-payments">
        <ProtectedRoute component={AdminWithdrawPayments} />
      </Route>
      <Route path="/admin/sms-ranges">
        <ProtectedRoute component={AdminSmsRanges} />
      </Route>
      <Route path="/admin/agent-requests">
        <ProtectedRoute component={AdminAgentRequests} />
      </Route>
      <Route path="/send-sms">
        <ProtectedRoute component={SendSmsPage} />
      </Route>
      <Route path="/sms-test">
        <ProtectedRoute component={SmsTestPage} />
      </Route>
      <Route path="/tester-dashboard">
        <ProtectedRoute component={TesterDashboard} />
      </Route>
      <Route path="/clients">
        <ProtectedRoute component={ClientsPage} />
      </Route>
      <Route path="/requests">
        <ProtectedRoute component={AgentNumberRequests} />
      </Route>
      <Route path="/statistics">
        <ProtectedRoute component={StatisticsPage} />
      </Route>
      <Route path="/reports">
        <ProtectedRoute component={ReportsPage} />
      </Route>
      <Route path="/credit-billing">
        <ProtectedRoute component={CreditBillingPage} />
      </Route>
      <Route path="/telegram-bot-settings">
        <ProtectedRoute component={TelegramBotSettingsPage} />
      </Route>
      <Route path="/transaction-history">
        <ProtectedRoute component={TransactionHistoryPage} />
      </Route>
      <Route path="/notifications">
        <ProtectedRoute component={NotificationsPage} />
      </Route>
      <Route path="/logs">
        <ProtectedRoute component={LogsPage} />
      </Route>
      <Route path="/my-activity">
        <ProtectedRoute component={MyActivityPage} />
      </Route>
      <Route path="/my-profile">
        <ProtectedRoute component={MyProfilePage} />
      </Route>
      <Route path="/users-activity">
        <ProtectedRoute component={UsersActivityPage} />
      </Route>
      <Route path="/sms-cdr">
        <ProtectedRoute component={SmsCdrPage} />
      </Route>
      <Route path="/agentdashboard">
        <ProtectedRoute component={AgentDashboardPage} />
      </Route>
      <Route path="/sms-stats">
        <ProtectedRoute component={SmsStatsPage} />
      </Route>
      <Route path="/range-stats">
        <ProtectedRoute component={RangeStatsPage} />
      </Route>
      <Route path="/current-programs">
        <ProtectedRoute component={CurrentProgramsPage} />
      </Route>
      <Route path="/current-websites">
        <ProtectedRoute component={CurrentWebsitesPage} />
      </Route>
      <Route path="/support">
        <ProtectedRoute component={TechnicalSupportPage} />
      </Route>
      <Route path="/admin/support-conversations">
        <ProtectedRoute component={AdminSupportConversations} />
      </Route>
      <Route path="/admin/api-management">
        <ProtectedRoute component={ApiManagementPage} />
      </Route>
      <Route path="/admin/announcements">
        <ProtectedRoute component={AdminAnnouncements} />
      </Route>
      <Route path="/admin/news">
        <ProtectedRoute component={AdminNewsManagement} />
      </Route>
      <Route path="/admin/smpp-providers">
        <ProtectedRoute component={SmppProvidersPage} />
      </Route>
      <Route path="/admin/smpp-gateway">
        <ProtectedRoute component={SmppGatewayPage} />
      </Route>
      <Route path="/admin/platform-info">
        <ProtectedRoute component={PlatformInfoPage} />
      </Route>
      <Route path="/admin/http-connection">
        <ProtectedRoute component={HttpConnectionPage} />
      </Route>
      <Route path="/admin/http-forwarding">
        <ProtectedRoute component={HttpForwardingPage} />
      </Route>
      <Route path="/admin/http">
        <ProtectedRoute component={AdminHttpPage} />
      </Route>
      <Route path="/admin/api-connections">
        <ProtectedRoute component={AdminApiConnectionsPage} />
      </Route>
      <Route path="/admin/http-incoming">
        <ProtectedRoute component={AdminHttpIncomingPage} />
      </Route>
      <Route path="/admin/dlr-messages">
        <ProtectedRoute component={AdminDlrMessagesPage} />
      </Route>
      <Route path="/admin/incoming-messages">
        <ProtectedRoute component={AdminIncomingMessagesPage} />
      </Route>
      <Route path="/admin/time-settings">
        <ProtectedRoute component={TimeSettingPage} />
      </Route>
      <Route path="/admin/system-accounts">
        <ProtectedRoute component={SystemAccountsPage} />
      </Route>
      <Route path="/admin/external-database">
        <ProtectedRoute component={ExternalDatabasePage} />
      </Route>
      <Route path="/agent/latest-sources">
        <ProtectedRoute component={AgentLatestSources} />
      </Route>
      <Route path="/admin/latest-sources">
        <ProtectedRoute component={AdminLatestSources} />
      </Route>
      <Route path="/data-center" component={DataCenter} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <TooltipProvider>
              <ErrorBoundary>
                <Toaster />
                <Router />
              </ErrorBoundary>
            </TooltipProvider>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
