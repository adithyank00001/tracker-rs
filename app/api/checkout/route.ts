import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { webhookLog } from "@/lib/webhook-logger";

const PLAN_TO_ENV_KEY = {
  starter: "NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER",
  growth: "NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH",
  pro: "NEXT_PUBLIC_DODO_PRODUCT_ID_PRO",
} as const;

const PLAN_TO_ENV_KEY_YEARLY = {
  starter: "NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER_YEARLY",
  growth: "NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH_YEARLY",
  pro: "NEXT_PUBLIC_DODO_PRODUCT_ID_PRO_YEARLY",
} as const;

type PlanKey = keyof typeof PLAN_TO_ENV_KEY;

function getProductIdForPlan(
  plan: string | undefined | null,
  yearly?: boolean
): string | undefined {
  const key = plan?.toLowerCase() as PlanKey | undefined;
  if (key && key in PLAN_TO_ENV_KEY) {
    const envKey = yearly && key in PLAN_TO_ENV_KEY_YEARLY
      ? PLAN_TO_ENV_KEY_YEARLY[key as keyof typeof PLAN_TO_ENV_KEY_YEARLY]
      : PLAN_TO_ENV_KEY[key];
    return process.env[envKey];
  }
  return process.env.NEXT_PUBLIC_DODO_PRODUCT_ID;
}

export async function POST(request: Request) {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  if (!apiKey) {
    return NextResponse.json(
      { error: "DODO_PAYMENTS_API_KEY is not configured." },
      { status: 500 },
    );
  }

  let body: { plan?: string; yearly?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // allow empty body for LTD checkout
  }

  const productId = getProductIdForPlan(body.plan ?? undefined, body.yearly);

  webhookLog("[DODO_CHECKOUT]", "Checkout request", {
    body_plan: body.plan,
    body_yearly: body.yearly,
    productId_set: !!productId,
    productId_last6: productId ? productId.slice(-6) : null,
  });

  if (!productId) {
    const plan = (body.plan ?? "").toLowerCase();
    const yearly = !!body.yearly;
    const envKey =
      yearly && plan === "starter"
        ? "NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER_YEARLY"
        : yearly && plan === "growth"
          ? "NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH_YEARLY"
          : yearly && plan === "pro"
            ? "NEXT_PUBLIC_DODO_PRODUCT_ID_PRO_YEARLY"
            : plan === "starter"
              ? "NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER"
              : plan === "growth"
                ? "NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH"
                : plan === "pro"
                  ? "NEXT_PUBLIC_DODO_PRODUCT_ID_PRO"
                  : "NEXT_PUBLIC_DODO_PRODUCT_ID";
    return NextResponse.json(
      { error: `${envKey} is not configured.` },
      { status: 500 },
    );
  }

  if (!siteUrl) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_SITE_URL is not configured." },
      { status: 500 },
    );
  }

  // Decide whether to use Dodo test or live environment. or live environment.
  // - DODO_ENV="test"  -> https://test.dodopayments.com
  // - anything else     -> https://live.dodopayments.com
  const dodoEnv = process.env.DODO_ENV;
  const dodoBaseUrl =
    dodoEnv && dodoEnv.toLowerCase() === "test"
      ? "https://test.dodopayments.com"
      : "https://live.dodopayments.com";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Guest checkout: no login required. If user is logged in we pass their id
  // so the webhook can attribute payment to them; otherwise Dodo collects
  // email in checkout and we create the account after payment (webhook).
  const hasPlan = body.plan != null && String(body.plan).toLowerCase() in PLAN_TO_ENV_KEY;
  const metadata: Record<string, string> = {};
  if (user) {
    metadata.supabase_user_id = user.id;
    if (user.email) metadata.supabase_user_email = user.email;
  }
  // So webhook can save plan_type as "subs" for subscription, "ltd" for one-time.
  metadata.plan_type = hasPlan ? "subs" : "ltd";
  if (hasPlan && body.yearly) {
    metadata.billing_interval = "yearly";
  }

  webhookLog("[DODO_CHECKOUT]", "Creating checkout", {
    hasPlan,
    plan_type: metadata.plan_type,
    metadata_keys: Object.keys(metadata),
    supabase_user_id: metadata.supabase_user_id ?? "(guest)",
    productId_last6: productId ? productId.slice(-6) : null,
    dodoBaseUrl,
  });

  try {
    // According to Dodo Payments official docs, the checkout
    // sessions endpoint is https://{test|live}.dodopayments.com/checkouts.
    // We pick test vs live based on DODO_ENV.
    const response = await fetch(`${dodoBaseUrl}/checkouts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        // Dodo expects a product_cart array, not top-level product_id
        product_cart: [
          {
            product_id: productId,
            quantity: 1,
          },
        ],
        metadata,
        // Dodo uses a single return_url for both success and cancel,
        // and appends status information as query params.
        return_url: `${siteUrl}/login?from=checkout&redirectTo=/dashboard`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "Unknown error");
      webhookLog("[DODO_CHECKOUT]", "Dodo checkout API error", {
        status: response.status,
        body: errorText || "<empty body>",
      });
      // Dodo returns { code: "ERROR_CODE", message: "Human readable" } - surface the real reason
      let dodoMessage = "";
      let dodoCode = "";
      try {
        if (errorText?.trim()) {
          const dodoJson = JSON.parse(errorText) as { code?: string; message?: string };
          dodoCode = dodoJson.code ?? "";
          dodoMessage = dodoJson.message ?? "";
        }
      } catch {
        dodoMessage = errorText?.trim() ?? "";
      }
      // If Dodo sent no body, suggest fixes by status code
      if (!dodoMessage) {
        if (response.status === 401) {
          dodoMessage =
            "Invalid or wrong API key. For live mode use a Live API key from Dodo dashboard (not Test key).";
        } else if (response.status === 403) {
          dodoMessage = "API key does not have permission for this action.";
        } else if (response.status === 404) {
          dodoMessage =
            "Product not found. Use product IDs from Dodo Live dashboard (Test product IDs do not work in live mode).";
        } else if (response.status === 422) {
          dodoMessage =
            "Invalid request (e.g. wrong product ID or body). Use Live product IDs and check request format.";
        } else {
          dodoMessage = "Check your live API key and that product IDs are from Dodo Live (not Test).";
        }
      }
      const fullError = dodoCode
        ? `Dodo: ${dodoMessage} [${dodoCode}]`
        : `Dodo: ${dodoMessage}`;
      return NextResponse.json(
        { error: fullError, dodoStatus: response.status, details: errorText || undefined },
        { status: 500 },
      );
    }

    const data = (await response.json()) as {
      checkout_url?: string;
      url?: string;
      [key: string]: unknown;
    };

    const checkoutUrl = data.checkout_url ?? data.url;

    webhookLog("[DODO_CHECKOUT]", "Checkout created", {
      has_url: !!checkoutUrl,
      response_keys: Object.keys(data),
    });

    if (!checkoutUrl || typeof checkoutUrl !== "string") {
      return NextResponse.json(
        { error: "No checkout URL returned from Dodo Payments." },
        { status: 500 },
      );
    }

    return NextResponse.json({ url: checkoutUrl });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    webhookLog("[DODO_CHECKOUT]", "Error creating Dodo checkout session", { error: errMsg });

    return NextResponse.json(
      {
        error: `Checkout request failed: ${errMsg}. Check network and that ${dodoBaseUrl} is reachable.`,
      },
      { status: 500 },
    );
  }
}
