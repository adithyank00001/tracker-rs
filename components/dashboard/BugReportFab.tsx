"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { reportBug } from "@/app/actions/report-bug";

export function BugReportFab() {
  const [open, setOpen] = useState(false);
  const [reportText, setReportText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<"form" | "success">("form");

  const maxLength = 2000;
  const remaining = maxLength - reportText.length;

  async function handleSubmit() {
    if (!reportText.trim()) {
      toast.error("Please describe the issue before submitting.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await reportBug(reportText);
      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success("Thanks! Your report has been saved.");
      setStep("success");
    } catch (error) {
      console.error("BugReportFab: submit failed", error);
      toast.error(
        "Something went wrong while sending your report. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      // Reset state when dialog closes so next open starts fresh
      setReportText("");
      setStep("form");
      setSubmitting(false);
    }
  }

  const encodedMessage = encodeURIComponent(
    `Issue report from app:\n\n${reportText.trim()}`,
  );
  const whatsappHref = `https://wa.me/918891993882?text=${encodedMessage}`;

  return (
    <div className="fixed bottom-4 right-4 z-40 md:bottom-6 md:right-6">
      <AlertDialog open={open} onOpenChange={handleOpenChange}>
        <AlertDialogTrigger asChild>
          <Button
            variant="default"
            size="lg"
            className="shadow-lg shadow-primary/30 rounded-full px-4 md:px-5 gap-2"
            aria-label="Report an issue"
          >
            <MessageCircle className="h-4 w-4" />
            <span className="hidden sm:inline">Report an issue</span>
            <span className="sm:hidden">Issue</span>
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent
          size="sm"
          className="bg-card/95 backdrop-blur-md"
        >
          {step === "form" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Report an issue</AlertDialogTitle>
                <AlertDialogDescription>
                  Describe what went wrong and what you were trying to do.
                  This helps us fix it faster.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <div className="space-y-2">
                <Textarea
                  value={reportText}
                  onChange={(event) =>
                    setReportText(event.target.value.slice(0, maxLength))
                  }
                  placeholder="Example: I clicked on Start instant search, but nothing happened. I expected to see new leads for my keyword."
                  rows={5}
                />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Include as much detail as you can.</span>
                  <span>{remaining} characters left</span>
                </div>
              </div>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleSubmit}
                  disabled={submitting}
                >
                  {submitting ? "Sending..." : "Submit"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Thank you for your report</AlertDialogTitle>
                <AlertDialogDescription>
                  Your report has been saved. If you want, you can also send it
                  directly on WhatsApp so we can respond faster.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                >
                  Done
                </Button>
                <Button
                  asChild
                  variant="default"
                >
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Report via WhatsApp
                  </a>
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

