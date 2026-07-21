import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service | LeadRabbit AI",
  description: "Terms of Service for LeadRabbit AI",
};

export default function TermsPage() {
  return (
    <div className="container mx-auto px-4 py-16 md:py-24">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="space-y-2 text-center">
          <h1 className="text-4xl font-bold tracking-tight">
            Terms of Service
          </h1>
          <p className="text-muted-foreground">
            Last Updated: February 11, 2026
          </p>
        </div>

        <div className="prose prose-slate dark:prose-invert max-w-none space-y-6">
          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">1. Acceptance of Terms</h2>
            <p>
              By accessing <strong>LeadRabbit AI</strong>, you agree to be bound
              by these terms. If you do not agree, do not use our services.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">
              2. Description of Service
            </h2>
            <p>
              <strong>LeadRabbit AI</strong> is a social listening tool that
              aggregates publicly available data from Reddit for market research
              purposes. We are not affiliated with Reddit Inc.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">
              3. Billing and Free Trials
            </h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong>Trial Terms:</strong> By signing up for a free trial,
                you authorize us to charge your payment method the subscription
                fee automatically after the trial period ends, unless cancelled.
              </li>
              <li>
                <strong>Subscription Renewal:</strong> Your subscription will
                automatically renew at the end of each billing cycle unless you
                cancel it.
              </li>
              <li>
                <strong>Price Changes:</strong> We reserve the right to change
                pricing with 30 days notice.
              </li>
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">
              4. User Conduct (Anti-Abuse)
            </h2>
            <p>You agree NOT to use our service to:</p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                Spam, harass, or solicit users on Reddit in violation of
                Reddit's Content Policy.
              </li>
              <li>
                Use the data for unauthorized surveillance or illegal
                activities.
              </li>
            </ul>
            <p>
              Violation of this section will result in immediate account
              termination without refund.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">
              5. Limitation of Liability
            </h2>
            <p>
              <strong>LeadRabbit AI</strong> shall not be liable for any
              indirect, incidental, or consequential damages resulting from your
              use of the service. We do not guarantee the accuracy of data
              retrieved from third-party platforms.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">
              6. LIFETIME DEAL (LTD) SPECIFIC TERMS
            </h2>
            <h3 className="text-xl font-semibold mt-4">
              6.1 Definition of "Lifetime"
            </h3>
            <p>
              The term "Lifetime" refers to the lifetime of the{" "}
              <strong>LeadRabbit Version 1.x</strong> product line ("Product
              Lifetime"). It does not refer to the lifetime of the user or an
              indefinite period of time.
            </p>
            <h3 className="text-xl font-semibold mt-4">
              6.2 Version 1.x Scope
            </h3>
            <p>
              The Lifetime Deal grants you access to all current features
              available in Version 1. You acknowledge that:
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                This license covers <strong>Version 1.x only</strong>.
              </li>
              <li>
                Future major releases (e.g., "LeadRabbit v2.0") that involve
                significant new technology, architecture changes, or third-party
                costs are <strong>not included</strong> and may be offered as a
                separate purchase or paid upgrade.
              </li>
              <li>
                You are not obligated to upgrade, and your Version 1 access will
                remain active for as long as we support that version.
              </li>
            </ul>
            <h3 className="text-xl font-semibold mt-4">
              6.3 Service Continuity & Sunsetting
            </h3>
            <p>
              We reserve the right to discontinue ("Sunset") Version 1 or the
              entire Service at any time due to technical or business viability
              (e.g., changes in Reddit&apos;s API pricing).
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong>Notice Period:</strong> If we decide to Sunset Version
                1, we will provide at least{" "}
                <strong>30 days&apos; notice</strong> via email.
              </li>
              <li>
                <strong>No Refunds:</strong> In the event of a Service shutdown
                or Version 1 Sunset after the initial 30-day refund window (see
                Refund Policy), no partial or full refunds will be issued.
              </li>
            </ul>
            <h3 className="text-xl font-semibold mt-4">6.4 Fair Use Policy</h3>
            <p>
              To prevent abuse of our infrastructure, Lifetime Deal accounts are
              subject to a <strong>Fair Use Limit</strong> (e.g., up to 5,000
              lead scans per month). We reserve the right to throttle or
              temporarily suspend accounts that exceed this limit or place an
              unreasonable burden on our API resources.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
