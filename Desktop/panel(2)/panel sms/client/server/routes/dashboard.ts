import { Router } from "express";
import { storage } from "../storage";
import { requireAuth, requireAdmin, requireAdminOrSubAdmin } from "../middleware/auth";
import { getUsdToEgpRate, convertUsdToEgp } from "../exchange-rate";
import { insertCountrySchema } from "@shared/schema";
import { z } from "zod";

export function registerDashboardRoutes(router: Router) {
  router.get("/stats", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      const sessionRole = req.session.userRole;
      const isAdmin = sessionRole === "admin";
      const isTester = sessionRole === "tester";

      let stats;
      let smsNumbersCount = 0;

      if (isAdmin) {
        stats = await storage.getMessageStatsFromOwnership({ excludeTest: true });
        if (stats.today === 0 && stats.yesterday === 0 && stats.week === 0) {
          stats = await storage.getMessageStats(undefined);
        }
        const phoneNumbersList = await storage.getPhoneNumbers();
        smsNumbersCount = phoneNumbersList.length;
      } else if (isTester) {
        stats = await storage.getMessageStatsFromOwnership({ ownerUserId: sessionUserId!, ownerRole: "TEST" });
        const userNumbers = await storage.getSmsNumbersByUser(sessionUserId!);
        smsNumbersCount = userNumbers.length;
      } else if (sessionRole === "agent") {
        stats = await storage.getMessageStatsFromOwnership({ agentId: sessionUserId!, includeAgentOwn: true });
        const allAssignments = await storage.getNumberAssignmentsForAgentAndClients(sessionUserId!);
        smsNumbersCount = allAssignments.filter(a => !a.removedAt).length;
        const [monthPayment, totalWithdrawn] = await Promise.all([
          storage.getMonthlyPayout({ agentId: sessionUserId!, includeAgentOwn: true }),
          storage.getTotalApprovedWithdrawals(sessionUserId!),
        ]);
        const netBalance = Math.max(0, monthPayment - totalWithdrawn);
        return res.json({ ...stats, smsNumbers: smsNumbersCount, monthPayment: Math.round(netBalance * 100) / 100 });
      } else if (sessionRole === "client") {
        stats = await storage.getMessageStatsFromOwnership({ clientId: sessionUserId!, ownerRole: "CLIENT" });
        const allNumbers = await storage.getSmsNumbers();
        smsNumbersCount = allNumbers.filter(n => n.clientId === sessionUserId && !n.deletedAt).length;
        const monthPayment = await storage.getMonthlyPayout({ clientId: sessionUserId! });
        return res.json({ ...stats, smsNumbers: smsNumbersCount, monthPayment: Math.round(monthPayment * 100) / 100 });
      } else {
        stats = await storage.getMessageStatsFromOwnership({ ownerUserId: sessionUserId! });
        const userNumbers = await storage.getSmsNumbersByUser(sessionUserId!);
        smsNumbersCount = userNumbers.length;
      }

      res.json({ ...stats, smsNumbers: smsNumbersCount });
    } catch (error) {
      res.status(500).json({ message: "Failed to get stats" });
    }
  });

  router.get("/chart-data", requireAuth, async (req, res) => {
    try {
      const sessionUserId = req.session.userId;
      const sessionRole = req.session.userRole;
      const isAdmin = sessionRole === "admin";
      const isTester = sessionRole === "tester";

      let chartData;

      if (isAdmin) {
        chartData = await storage.getChartDataFromOwnership({ excludeTest: true });
        const hasData = chartData.some(d => d.count > 0);
        if (!hasData) {
          chartData = await storage.getChartData(undefined);
        }
      } else if (isTester) {
        chartData = await storage.getChartDataFromOwnership({ ownerUserId: sessionUserId!, ownerRole: "TEST" });
      } else if (sessionRole === "agent") {
        chartData = await storage.getChartDataFromOwnership({ agentId: sessionUserId!, includeAgentOwn: true });
      } else if (sessionRole === "client") {
        chartData = await storage.getChartDataFromOwnership({ clientId: sessionUserId!, ownerRole: "CLIENT" });
      } else {
        chartData = await storage.getChartDataFromOwnership({ ownerUserId: sessionUserId! });
      }

      res.json(chartData);
    } catch (error) {
      res.status(500).json({ message: "Failed to get chart data" });
    }
  });

  router.get("/exchange-rate", requireAuth, async (_req, res) => {
    try {
      const rate = await getUsdToEgpRate();
      res.json({ usdToEgp: rate, updatedAt: new Date().toISOString() });
    } catch (error) {
      res.status(500).json({ message: "Failed to get exchange rate" });
    }
  });

  router.get("/dashboard-stats", requireAdmin, async (req, res) => {
    try {
      const dashStats = await storage.getDashboardStats();
      const rate = await getUsdToEgpRate();
      res.json({ ...dashStats, exchangeRate: rate, estimatedProfitEgp: convertUsdToEgp(dashStats.estimatedProfit, rate) });
    } catch (error) {
      res.status(500).json({ message: "Failed to get dashboard stats" });
    }
  });

  router.get("/admin-dashboard-stats", requireAdminOrSubAdmin, async (req, res) => {
    try {
      const sessionRole = req.session.userRole;
      const sessionUserId = req.session.userId;

      if (sessionRole === "tester") {
        const testerStats = await storage.getMessageStatsFromOwnership({ ownerUserId: sessionUserId!, ownerRole: "TEST" });
        const rate = await getUsdToEgpRate();
        res.json({
          smsToday: testerStats.today,
          yesterdaySms: testerStats.yesterday,
          smsThisWeek: testerStats.week,
          paymentThisMonth: 0,
          exchangeRate: rate,
          paymentThisMonthEgp: 0,
          weeklyReports: [],
        });
        return;
      }

      const stats = await storage.getAdminDashboardStats();
      const rate = await getUsdToEgpRate();
      res.json({
        ...stats,
        exchangeRate: rate,
        paymentThisMonthEgp: convertUsdToEgp(stats.paymentThisMonth, rate),
        weeklyReports: stats.weeklyReports.map(w => ({
          ...w,
          paymentEgp: convertUsdToEgp(w.payment, rate),
        })),
      });
    } catch (error) {
      res.status(500).json({ message: "Failed to get admin dashboard stats" });
    }
  });

  router.get("/countries", requireAuth, async (req, res) => {
    try {
      const countries = await storage.getCountries();
      res.json(countries);
    } catch (error) {
      res.status(500).json({ message: "Failed to get countries" });
    }
  });

  router.post("/seed-countries", requireAdmin, async (req, res) => {
    try {
      const allCountries = [
        { name: "Afghanistan", code: "AF", price: "5" },
        { name: "Albania", code: "AL", price: "6" },
        { name: "Algeria", code: "DZ", price: "7" },
        { name: "Andorra", code: "AD", price: "8" },
        { name: "Angola", code: "AO", price: "5" },
        { name: "Argentina", code: "AR", price: "8" },
        { name: "Armenia", code: "AM", price: "6" },
        { name: "Australia", code: "AU", price: "12" },
        { name: "Austria", code: "AT", price: "10" },
        { name: "Azerbaijan", code: "AZ", price: "6" },
        { name: "Bahrain", code: "BH", price: "12" },
        { name: "Bangladesh", code: "BD", price: "5" },
        { name: "Belarus", code: "BY", price: "7" },
        { name: "Belgium", code: "BE", price: "10" },
        { name: "Benin", code: "BJ", price: "5" },
        { name: "Bhutan", code: "BT", price: "5" },
        { name: "Bolivia", code: "BO", price: "6" },
        { name: "Bosnia and Herzegovina", code: "BA", price: "7" },
        { name: "Botswana", code: "BW", price: "6" },
        { name: "Brazil", code: "BR", price: "9" },
        { name: "Brunei", code: "BN", price: "8" },
        { name: "Bulgaria", code: "BG", price: "7" },
        { name: "Burkina Faso", code: "BF", price: "5" },
        { name: "Burundi", code: "BI", price: "5" },
        { name: "Cambodia", code: "KH", price: "5" },
        { name: "Cameroon", code: "CM", price: "5" },
        { name: "Canada", code: "CA", price: "10" },
        { name: "Cape Verde", code: "CV", price: "6" },
        { name: "Central African Republic", code: "CF", price: "5" },
        { name: "Chad", code: "TD", price: "5" },
        { name: "Chile", code: "CL", price: "8" },
        { name: "China", code: "CN", price: "10" },
        { name: "Colombia", code: "CO", price: "7" },
        { name: "Comoros", code: "KM", price: "5" },
        { name: "Congo", code: "CG", price: "5" },
        { name: "Costa Rica", code: "CR", price: "7" },
        { name: "Croatia", code: "HR", price: "8" },
        { name: "Cuba", code: "CU", price: "6" },
        { name: "Cyprus", code: "CY", price: "9" },
        { name: "Czech Republic", code: "CZ", price: "9" },
        { name: "Denmark", code: "DK", price: "11" },
        { name: "Djibouti", code: "DJ", price: "5" },
        { name: "Dominican Republic", code: "DO", price: "7" },
        { name: "Ecuador", code: "EC", price: "6" },
        { name: "Egypt", code: "EG", price: "8" },
        { name: "El Salvador", code: "SV", price: "6" },
        { name: "Equatorial Guinea", code: "GQ", price: "5" },
        { name: "Eritrea", code: "ER", price: "5" },
        { name: "Estonia", code: "EE", price: "9" },
        { name: "Eswatini", code: "SZ", price: "5" },
        { name: "Ethiopia", code: "ET", price: "5" },
        { name: "Fiji", code: "FJ", price: "6" },
        { name: "Finland", code: "FI", price: "11" },
        { name: "France", code: "FR", price: "11" },
        { name: "Gabon", code: "GA", price: "5" },
        { name: "Gambia", code: "GM", price: "5" },
        { name: "Georgia", code: "GE", price: "6" },
        { name: "Germany", code: "DE", price: "11" },
        { name: "Ghana", code: "GH", price: "5" },
        { name: "Greece", code: "GR", price: "9" },
        { name: "Guatemala", code: "GT", price: "6" },
        { name: "Guinea", code: "GN", price: "5" },
        { name: "Guinea-Bissau", code: "GW", price: "5" },
        { name: "Guyana", code: "GY", price: "6" },
        { name: "Haiti", code: "HT", price: "5" },
        { name: "Honduras", code: "HN", price: "6" },
        { name: "Hungary", code: "HU", price: "8" },
        { name: "Iceland", code: "IS", price: "12" },
        { name: "India", code: "IN", price: "7" },
        { name: "Indonesia", code: "ID", price: "7" },
        { name: "Iran", code: "IR", price: "8" },
        { name: "Iraq", code: "IQ", price: "8" },
        { name: "Ireland", code: "IE", price: "11" },
        { name: "Israel", code: "IL", price: "12" },
        { name: "Italy", code: "IT", price: "10" },
        { name: "Ivory Coast", code: "CI", price: "5" },
        { name: "Jamaica", code: "JM", price: "7" },
        { name: "Japan", code: "JP", price: "13" },
        { name: "Jordan", code: "JO", price: "10" },
        { name: "Kazakhstan", code: "KZ", price: "7" },
        { name: "Kenya", code: "KE", price: "6" },
        { name: "Kuwait", code: "KW", price: "13" },
        { name: "Kyrgyzstan", code: "KG", price: "5" },
        { name: "Laos", code: "LA", price: "5" },
        { name: "Latvia", code: "LV", price: "9" },
        { name: "Lebanon", code: "LB", price: "10" },
        { name: "Lesotho", code: "LS", price: "5" },
        { name: "Liberia", code: "LR", price: "5" },
        { name: "Libya", code: "LY", price: "8" },
        { name: "Liechtenstein", code: "LI", price: "12" },
        { name: "Lithuania", code: "LT", price: "9" },
        { name: "Luxembourg", code: "LU", price: "12" },
        { name: "Madagascar", code: "MG", price: "5" },
        { name: "Malawi", code: "MW", price: "5" },
        { name: "Malaysia", code: "MY", price: "8" },
        { name: "Maldives", code: "MV", price: "7" },
        { name: "Mali", code: "ML", price: "5" },
        { name: "Malta", code: "MT", price: "9" },
        { name: "Mauritania", code: "MR", price: "5" },
        { name: "Mauritius", code: "MU", price: "6" },
        { name: "Mexico", code: "MX", price: "8" },
        { name: "Moldova", code: "MD", price: "6" },
        { name: "Monaco", code: "MC", price: "12" },
        { name: "Mongolia", code: "MN", price: "5" },
        { name: "Montenegro", code: "ME", price: "7" },
        { name: "Morocco", code: "MA", price: "8" },
        { name: "Mozambique", code: "MZ", price: "5" },
        { name: "Myanmar", code: "MM", price: "5" },
        { name: "Namibia", code: "NA", price: "6" },
        { name: "Nepal", code: "NP", price: "5" },
        { name: "Netherlands", code: "NL", price: "11" },
        { name: "New Zealand", code: "NZ", price: "11" },
        { name: "Nicaragua", code: "NI", price: "6" },
        { name: "Niger", code: "NE", price: "5" },
        { name: "Nigeria", code: "NG", price: "6" },
        { name: "North Korea", code: "KP", price: "5" },
        { name: "North Macedonia", code: "MK", price: "6" },
        { name: "Norway", code: "NO", price: "12" },
        { name: "Oman", code: "OM", price: "12" },
        { name: "Pakistan", code: "PK", price: "6" },
        { name: "Palestine", code: "PS", price: "8" },
        { name: "Panama", code: "PA", price: "7" },
        { name: "Papua New Guinea", code: "PG", price: "5" },
        { name: "Paraguay", code: "PY", price: "6" },
        { name: "Peru", code: "PE", price: "7" },
        { name: "Philippines", code: "PH", price: "7" },
        { name: "Poland", code: "PL", price: "9" },
        { name: "Portugal", code: "PT", price: "10" },
        { name: "Qatar", code: "QA", price: "14" },
        { name: "Romania", code: "RO", price: "8" },
        { name: "Russia", code: "RU", price: "9" },
        { name: "Rwanda", code: "RW", price: "5" },
        { name: "Saudi Arabia", code: "SA", price: "15" },
        { name: "Senegal", code: "SN", price: "5" },
        { name: "Serbia", code: "RS", price: "7" },
        { name: "Sierra Leone", code: "SL", price: "5" },
        { name: "Singapore", code: "SG", price: "12" },
        { name: "Slovakia", code: "SK", price: "9" },
        { name: "Slovenia", code: "SI", price: "9" },
        { name: "Somalia", code: "SO", price: "5" },
        { name: "South Africa", code: "ZA", price: "8" },
        { name: "South Korea", code: "KR", price: "12" },
        { name: "South Sudan", code: "SS", price: "5" },
        { name: "Spain", code: "ES", price: "10" },
        { name: "Sri Lanka", code: "LK", price: "6" },
        { name: "Sudan", code: "SD", price: "5" },
        { name: "Suriname", code: "SR", price: "6" },
        { name: "Sweden", code: "SE", price: "11" },
        { name: "Switzerland", code: "CH", price: "13" },
        { name: "Syria", code: "SY", price: "7" },
        { name: "Taiwan", code: "TW", price: "11" },
        { name: "Tajikistan", code: "TJ", price: "5" },
        { name: "Tanzania", code: "TZ", price: "5" },
        { name: "Thailand", code: "TH", price: "8" },
        { name: "Togo", code: "TG", price: "5" },
        { name: "Trinidad and Tobago", code: "TT", price: "7" },
        { name: "Tunisia", code: "TN", price: "7" },
        { name: "Turkey", code: "TR", price: "9" },
        { name: "Turkmenistan", code: "TM", price: "5" },
        { name: "Uganda", code: "UG", price: "5" },
        { name: "Ukraine", code: "UA", price: "7" },
        { name: "United Arab Emirates", code: "AE", price: "14" },
        { name: "United Kingdom", code: "UK", price: "12" },
        { name: "United States", code: "US", price: "10" },
        { name: "Uruguay", code: "UY", price: "8" },
        { name: "Uzbekistan", code: "UZ", price: "5" },
        { name: "Venezuela", code: "VE", price: "6" },
        { name: "Vietnam", code: "VN", price: "6" },
        { name: "Yemen", code: "YE", price: "6" },
        { name: "Zambia", code: "ZM", price: "5" },
        { name: "Zimbabwe", code: "ZW", price: "5" },
      ];

      const existingCountries = await storage.getCountries();
      const existingCodes = new Set(existingCountries.map(c => c.code));
      
      let addedCount = 0;
      for (const country of allCountries) {
        if (!existingCodes.has(country.code)) {
          await storage.createCountry(country);
          addedCount++;
        }
      }
      
      res.json({ message: `Added ${addedCount} new countries`, total: allCountries.length });
    } catch (error) {
      res.status(500).json({ message: "Failed to seed countries" });
    }
  });

  router.post("/admin/countries", requireAdmin, async (req, res) => {
    try {
      const { adminId, ...countryData } = req.body;
      if (!adminId) {
        return res.status(401).json({ message: "Unauthorized" });
      }
      const adminUser = await storage.getUser(adminId);
      if (!adminUser || (adminUser.role !== "admin" && adminUser.role !== "tester")) {
        return res.status(403).json({ message: "Admin access required" });
      }
      
      const data = insertCountrySchema.parse(countryData);
      const country = await storage.createCountry(data);
      res.json(country);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({ message: error.errors[0].message });
      }
      res.status(500).json({ message: "Failed to create country" });
    }
  });
}
