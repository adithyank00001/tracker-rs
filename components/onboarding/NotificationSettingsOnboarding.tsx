"use client";

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { updateSettings, testWebhookViaWorker } from "@/app/actions/settings";
import { toast } from "sonner";
import { Loader2, Webhook, Mail, MessageSquare } from "lucide-react";

const notificationSchema = z.object({
  slackWebhookUrl: z
    .string()
    .url("Invalid webhook URL")
    .optional()
    .or(z.literal("")),
  discordWebhookUrl: z
    .string()
    .url("Invalid webhook URL")
    .optional()
    .or(z.literal("")),
  notificationEmail: z
    .string()
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),
  emailNotificationsEnabled: z.boolean(),
  slackNotificationsEnabled: z.boolean(),
  discordNotificationsEnabled: z.boolean(),
});

type NotificationFormData = z.infer<typeof notificationSchema>;

interface NotificationSettingsOnboardingProps {
  initialSlackWebhookUrl?: string;
  initialDiscordWebhookUrl?: string;
  initialNotificationEmail?: string;
  initialEmailNotificationsEnabled?: boolean;
  initialSlackNotificationsEnabled?: boolean;
  initialDiscordNotificationsEnabled?: boolean;
  onValidationChange?: (isValid: boolean) => void;
}

export function NotificationSettingsOnboarding({
  initialSlackWebhookUrl = "",
  initialDiscordWebhookUrl = "",
  initialNotificationEmail = "",
  initialEmailNotificationsEnabled = true,
  initialSlackNotificationsEnabled = false,
  initialDiscordNotificationsEnabled = false,
  onValidationChange,
}: NotificationSettingsOnboardingProps) {
  const {
    register,
    setValue,
    watch,
    formState: { errors },
  } = useForm<NotificationFormData>({
    resolver: zodResolver(notificationSchema),
    defaultValues: {
      slackWebhookUrl: initialSlackWebhookUrl,
      discordWebhookUrl: initialDiscordWebhookUrl,
      notificationEmail: initialNotificationEmail,
      emailNotificationsEnabled: initialEmailNotificationsEnabled ?? true,
      slackNotificationsEnabled: initialSlackNotificationsEnabled ?? false,
      discordNotificationsEnabled: initialDiscordNotificationsEnabled ?? false,
    },
    mode: "onChange", // Validate on every change
  });

  // Watch all values to auto-save and validate
  const emailEnabled = watch("emailNotificationsEnabled");
  const slackEnabled = watch("slackNotificationsEnabled");
  const discordEnabled = watch("discordNotificationsEnabled");
  const notificationEmail = watch("notificationEmail");
  const slackWebhookUrl = watch("slackWebhookUrl");
  const discordWebhookUrl = watch("discordWebhookUrl");

  const [testingSlack, setTestingSlack] = useState(false);
  const [testingDiscord, setTestingDiscord] = useState(false);

  async function handleTestSlack() {
    const url = (slackWebhookUrl || "").trim();
    if (!url) {
      toast.error("Enter a Slack webhook URL first");
      return;
    }
    setTestingSlack(true);
    try {
      const result = await testWebhookViaWorker(url, "slack");
      if (result.success) {
        toast.success(
          "Test Slack notification sent. Check your Slack channel.",
        );
      } else {
        toast.error(result.error ?? "Slack test failed");
      }
    } finally {
      setTestingSlack(false);
    }
  }

  async function handleTestDiscord() {
    const url = (discordWebhookUrl || "").trim();
    if (!url) {
      toast.error("Enter a Discord webhook URL first");
      return;
    }
    setTestingDiscord(true);
    try {
      const result = await testWebhookViaWorker(url, "discord");
      if (result.success) {
        toast.success(
          "Test Discord notification sent. Check your Discord channel.",
        );
      } else {
        toast.error(result.error ?? "Discord test failed");
      }
    } finally {
      setTestingDiscord(false);
    }
  }

  // Auto-save changes whenever form values change
  useEffect(() => {
    const autoSave = async () => {
      const formData = new FormData();
      formData.append("slackWebhookUrl", slackWebhookUrl || "");
      formData.append("discordWebhookUrl", discordWebhookUrl || "");
      formData.append("notificationEmail", notificationEmail || "");
      formData.append(
        "emailNotificationsEnabled",
        emailEnabled ? "true" : "false",
      );
      formData.append(
        "slackNotificationsEnabled",
        slackEnabled ? "true" : "false",
      );
      formData.append(
        "discordNotificationsEnabled",
        discordEnabled ? "true" : "false",
      );

      await updateSettings(formData);
    };

    // Debounce auto-save by 500ms
    const timeoutId = setTimeout(autoSave, 500);
    return () => clearTimeout(timeoutId);
  }, [
    emailEnabled,
    slackEnabled,
    discordEnabled,
    notificationEmail,
    slackWebhookUrl,
    discordWebhookUrl,
  ]);

  // Check if at least one notification channel is properly configured
  useEffect(() => {
    const isEmailValid =
      emailEnabled &&
      (notificationEmail ?? "").trim().length > 0 &&
      !errors.notificationEmail;
    const isSlackValid =
      slackEnabled &&
      (slackWebhookUrl ?? "").trim().length > 0 &&
      !errors.slackWebhookUrl;
    const isDiscordValid =
      discordEnabled &&
      (discordWebhookUrl ?? "").trim().length > 0 &&
      !errors.discordWebhookUrl;

    const hasValidSettings = isEmailValid || isSlackValid || isDiscordValid;

    if (onValidationChange) {
      onValidationChange(hasValidSettings);
    }
  }, [
    emailEnabled,
    slackEnabled,
    discordEnabled,
    notificationEmail,
    slackWebhookUrl,
    discordWebhookUrl,
    errors,
    onValidationChange,
  ]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Notification Channels</CardTitle>
          <CardDescription>
            Enable notifications and configure webhook URLs for each channel.
            Changes are saved automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            {/* Email Notifications */}
            <div className="space-y-3">
              <div className="flex items-start gap-4">
                <div className="min-w-0 max-w-xl space-y-3">
                  <div className="flex items-center gap-3">
                    <Mail className="h-5 w-5 text-muted-foreground shrink-0" />
                    <div>
                      <Label
                        htmlFor="emailNotificationsEnabled"
                        className="text-base font-medium cursor-pointer"
                      >
                        Email Notifications
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Receive email notifications when leads are ready
                      </p>
                    </div>
                  </div>
                  <div className="ml-8 space-y-2">
                    <Label
                      htmlFor="notificationEmail"
                      className={!emailEnabled ? "text-muted-foreground" : ""}
                    >
                      Notification Email
                    </Label>
                    <div className="flex gap-2 max-w-md">
                      <div className="flex-1 min-w-0">
                        <Input
                          id="notificationEmail"
                          type="email"
                          placeholder="you@domain.com"
                          disabled={!emailEnabled}
                          {...register("notificationEmail")}
                        />
                        {errors.notificationEmail && notificationEmail && (
                          <p className="text-sm text-destructive mt-1">
                            {errors.notificationEmail.message}
                          </p>
                        )}
                      </div>
                      {/* Spacer so email input width matches Slack/Discord rows (same as Test button) */}
                      <Button
                        type="button"
                        variant="outline"
                        className="invisible pointer-events-none shrink-0"
                        tabIndex={-1}
                        aria-hidden
                      >
                        <Webhook className="h-4 w-4 mr-2" />
                        Test
                      </Button>
                    </div>
                    {!emailEnabled && (
                      <p className="text-sm text-muted-foreground">
                        Enable Email notifications to set your email address
                      </p>
                    )}
                  </div>
                </div>
                <Switch
                  id="emailNotificationsEnabled"
                  checked={emailEnabled}
                  onCheckedChange={(checked) =>
                    setValue("emailNotificationsEnabled", checked)
                  }
                  className="shrink-0 mt-1"
                />
              </div>
            </div>

            {/* Slack Notifications */}
            <div className="space-y-3">
              <div className="flex items-start gap-4">
                <div className="min-w-0 max-w-xl space-y-3">
                  <div className="flex items-center gap-3">
                    <MessageSquare className="h-5 w-5 text-muted-foreground shrink-0" />
                    <div>
                      <Label
                        htmlFor="slackNotificationsEnabled"
                        className="text-base font-medium cursor-pointer"
                      >
                        Slack Notifications
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Receive notifications in Slack when leads are ready
                      </p>
                    </div>
                  </div>
                  <div className="ml-8 space-y-2">
                    {slackEnabled ? (
                      <>
                        <Label htmlFor="slackWebhookUrl">
                          Slack Webhook URL
                        </Label>
                        <div className="flex gap-2 max-w-md items-center">
                          <Input
                            id="slackWebhookUrl"
                            type="url"
                            placeholder="https://hooks.slack.com/services/..."
                            className="flex-1 min-w-0"
                            {...register("slackWebhookUrl")}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="hidden"
                            onClick={handleTestSlack}
                            disabled={
                              testingSlack || !(slackWebhookUrl ?? "").trim()
                            }
                          >
                            {testingSlack ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <Webhook className="h-4 w-4 mr-2" />
                                Test
                              </>
                            )}
                          </Button>
                        </div>
                        {errors.slackWebhookUrl && slackWebhookUrl && (
                          <p className="text-sm text-destructive mt-1">
                            {errors.slackWebhookUrl.message}
                          </p>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>
                <Switch
                  id="slackNotificationsEnabled"
                  checked={slackEnabled}
                  onCheckedChange={(checked) =>
                    setValue("slackNotificationsEnabled", checked)
                  }
                  className="shrink-0 mt-1"
                />
              </div>
            </div>

            {/* Discord Notifications */}
            <div className="space-y-3">
              <div className="flex items-start gap-4">
                <div className="min-w-0 max-w-xl space-y-3">
                  <div className="flex items-center gap-3">
                    <MessageSquare className="h-5 w-5 text-muted-foreground shrink-0" />
                    <div>
                      <Label
                        htmlFor="discordNotificationsEnabled"
                        className="text-base font-medium cursor-pointer"
                      >
                        Discord Notifications
                      </Label>
                      <p className="text-sm text-muted-foreground">
                        Receive notifications in Discord when leads are ready
                      </p>
                    </div>
                  </div>
                  <div className="ml-8 space-y-2">
                    {discordEnabled ? (
                      <>
                        <Label htmlFor="discordWebhookUrl">
                          Discord Webhook URL
                        </Label>
                        <div className="flex gap-2 max-w-md items-center">
                          <Input
                            id="discordWebhookUrl"
                            type="url"
                            placeholder="https://discord.com/api/webhooks/..."
                            className="flex-1 min-w-0"
                            {...register("discordWebhookUrl")}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="hidden"
                            onClick={handleTestDiscord}
                            disabled={
                              testingDiscord ||
                              !(discordWebhookUrl ?? "").trim()
                            }
                          >
                            {testingDiscord ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <>
                                <Webhook className="h-4 w-4 mr-2" />
                                Test
                              </>
                            )}
                          </Button>
                        </div>
                        {errors.discordWebhookUrl && discordWebhookUrl && (
                          <p className="text-sm text-destructive mt-1">
                            {errors.discordWebhookUrl.message}
                          </p>
                        )}
                      </>
                    ) : null}
                  </div>
                </div>
                <Switch
                  id="discordNotificationsEnabled"
                  checked={discordEnabled}
                  onCheckedChange={(checked) =>
                    setValue("discordNotificationsEnabled", checked)
                  }
                  className="shrink-0 mt-1"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
