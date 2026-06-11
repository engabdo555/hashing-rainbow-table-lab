import { useLocation } from "wouter";
import { motion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useLanguage } from "@/contexts/LanguageContext";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { registerWithCodeSchema, type RegisterWithCode } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Mail, Lock, Loader2, MessageSquare, User, Key } from "lucide-react";
import { Link } from "wouter";

export default function RegisterPage() {
  const { t, isRTL } = useLanguage();
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const form = useForm<RegisterWithCode>({
    resolver: zodResolver(registerWithCodeSchema),
    defaultValues: {
      firstName: "",
      secondName: "",
      email: "",
      password: "",
      activationCode: "",
    },
  });

  const registerMutation = useMutation({
    mutationFn: async (data: RegisterWithCode) => {
      const response = await apiRequest("POST", "/api/auth/register", data);
      return response.json();
    },
    onSuccess: () => {
      toast({
        title: t("createAccount"),
        description: t("createAccountBtn"),
      });
      setLocation("/login");
    },
    onError: (error: any) => {
      let msg = "Registration failed";
      try {
        const raw = error.message || "";
        const jsonPart = raw.substring(raw.indexOf("{"));
        if (jsonPart) {
          const parsed = JSON.parse(jsonPart);
          msg = parsed.message || msg;
        }
      } catch {
        msg = error.message || msg;
      }
      toast({
        title: t("error"),
        description: msg,
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: RegisterWithCode) => {
    registerMutation.mutate(data);
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-transparent to-primary/10" />
      <motion.div
        className="absolute top-10 left-10 w-72 h-72 bg-primary/10 rounded-full blur-3xl"
        animate={{
          scale: [1, 1.2, 1],
          opacity: [0.3, 0.5, 0.3],
        }}
        transition={{ duration: 8, repeat: Infinity }}
      />
      <motion.div
        className="absolute bottom-10 right-10 w-96 h-96 bg-primary/5 rounded-full blur-3xl"
        animate={{
          scale: [1.2, 1, 1.2],
          opacity: [0.2, 0.4, 0.2],
        }}
        transition={{ duration: 10, repeat: Infinity }}
      />

      <div className="absolute top-4 right-4 flex items-center gap-2 flex-wrap z-10">
        <LanguageToggle />
        <ThemeToggle />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="w-full max-w-md relative z-10"
      >
        <Card className="border-border/50 backdrop-blur-sm bg-card/80">
          <CardHeader className="text-center pb-2">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: "spring", duration: 0.8 }}
              className="mx-auto mb-4 p-4 rounded-full bg-primary/10"
            >
              <MessageSquare className="h-10 w-10 text-primary" />
            </motion.div>
            <motion.h1
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="text-3xl font-bold bg-gradient-to-r from-primary to-primary/60 bg-clip-text text-transparent"
            >
              {t("createAccount")}
            </motion.h1>
          </CardHeader>
          <CardContent className="pt-6">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <motion.div
                  initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.3 }}
                >
                  <FormField
                    control={form.control}
                    name="firstName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-foreground/80">{t("firstName")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <User className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground`} />
                            <Input
                              {...field}
                              placeholder={t("firstName")}
                              className={`${isRTL ? 'pr-10' : 'pl-10'} h-12 bg-background/50 border-border/50 focus:border-primary transition-colors`}
                              data-testid="input-first-name"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.35 }}
                >
                  <FormField
                    control={form.control}
                    name="secondName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-foreground/80">{t("secondName")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <User className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground`} />
                            <Input
                              {...field}
                              placeholder={t("secondName")}
                              className={`${isRTL ? 'pr-10' : 'pl-10'} h-12 bg-background/50 border-border/50 focus:border-primary transition-colors`}
                              data-testid="input-second-name"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.4 }}
                >
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-foreground/80">{t("email")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Mail className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground`} />
                            <Input
                              {...field}
                              type="email"
                              placeholder="name@example.com"
                              className={`${isRTL ? 'pr-10' : 'pl-10'} h-12 bg-background/50 border-border/50 focus:border-primary transition-colors`}
                              data-testid="input-email"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.45 }}
                >
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-foreground/80">{t("password")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Lock className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground`} />
                            <Input
                              {...field}
                              type="password"
                              placeholder="••••••••"
                              className={`${isRTL ? 'pr-10' : 'pl-10'} h-12 bg-background/50 border-border/50 focus:border-primary transition-colors`}
                              data-testid="input-password"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.5 }}
                >
                  <FormField
                    control={form.control}
                    name="activationCode"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-foreground/80">{t("activationCode")}</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Key className={`absolute ${isRTL ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground`} />
                            <Input
                              {...field}
                              placeholder={t("activationCode")}
                              className={`${isRTL ? 'pr-10' : 'pl-10'} h-12 bg-background/50 border-border/50 focus:border-primary transition-colors`}
                              data-testid="input-activation-code"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </motion.div>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.55 }}
                >
                  <Button
                    type="submit"
                    size="lg"
                    className="w-full font-semibold"
                    disabled={registerMutation.isPending}
                    data-testid="button-register"
                  >
                    {registerMutation.isPending ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      t("createAccountBtn")
                    )}
                  </Button>
                </motion.div>
              </form>
            </Form>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.6 }}
              className="mt-6 text-center"
            >
              <p className="text-sm text-muted-foreground">
                {t("alreadyHaveAccount")}{" "}
                <Link href="/login" className="text-primary hover:underline font-medium" data-testid="link-login">
                  {t("login")}
                </Link>
              </p>
            </motion.div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
