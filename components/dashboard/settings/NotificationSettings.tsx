"use client";

import { useState } from "react";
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

interface NotificationSettingsProps {
  initialSlackWebhookUrl?: string;
  initialDiscordWebhookUrl?: string;
  initialNotificationEmail?: string;
  initialEmailNotificationsEnabled?: boolean;
  initialSlackNotificationsEnabled?: boolean;
  initialDiscordNotificationsEnabled?: boolean;
}

export function NotificationSettings({
  initialSlackWebhookUrl = "",
  initialDiscordWebhookUrl = "",
  initialNotificationEmail = "",
  initialEmailNotificationsEnabled = true,
  initialSlackNotificationsEnabled = false,
  initialDiscordNotificationsEnabled = false,
}: NotificationSettingsProps) {
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { isSubmitting, errors, isDirty },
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
  });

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

  async function onSubmit(data: NotificationFormData) {
    const formData = new FormData();
    formData.append("slackWebhookUrl", data.slackWebhookUrl || "");
    formData.append("discordWebhookUrl", data.discordWebhookUrl || "");
    formData.append("notificationEmail", data.notificationEmail || "");
    formData.append(
      "emailNotificationsEnabled",
      data.emailNotificationsEnabled ? "true" : "false",
    );
    formData.append(
      "slackNotificationsEnabled",
      data.slackNotificationsEnabled ? "true" : "false",
    );
    formData.append(
      "discordNotificationsEnabled",
      data.discordNotificationsEnabled ? "true" : "false",
    );

    const result = await updateSettings(formData);

    if (result.success) {
      toast.success("Notification settings saved successfully!");
      reset(data);
    } else {
      toast.error("error" in result ? result.error : "Failed to save settings");
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Notification Channels</CardTitle>
          <CardDescription>
            Enable notifications and configure webhook URLs for each channel
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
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
                    <div className="flex gap-2 max-w-md">
                      <div className="flex-1 min-w-0">
                        <Input
                          id="notificationEmail"
                          type="email"
                          placeholder="Notification email (you@domain.com)"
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
                        <div className="flex gap-2 max-w-md items-center">
                          <Input
                            id="slackWebhookUrl"
                            type="url"
                            placeholder="Slack Webhook URL (https://hooks.slack.com/services/...)"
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
                      </>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Enable Slack notifications to configure webhook URL
                      </p>
                    )}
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
                        <div className="flex gap-2 max-w-md items-center">
                          <Input
                            id="discordWebhookUrl"
                            type="url"
                            placeholder="Discord Webhook URL (https://discord.com/api/webhooks/...)"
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

            {isDirty && (
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Save Notification Settings
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
