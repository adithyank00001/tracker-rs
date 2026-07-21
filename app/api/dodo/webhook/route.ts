import { NextResponse, type NextRequest } from "next/server";
import { Webhook } from "standardwebhooks";
import { supabase as supabaseServiceRole } from "@/lib/supabase";
import { webhookLog } from "@/lib/webhook-logger";
import { PLAN_LIMITS_CONFIG } from "@/lib/plan-limits";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  webhookLog("[DODO_WEBHOOK]", "========== WEBHOOK REQUEST START ==========");

  // Support multiple env var names for the webhook signing secret:
  // - DODO_WEBHOOK_SECRET (docs)
  // - DODO_PAYMENTS_WEBHOOK_SECRET
  // - DODO_PAYMENTS_WEBHOOK_KEY (e.g. from Dodo dashboard or mcp)
  const secret =
    process.env.DODO_WEBHOOK_SECRET ??
    process.env.DODO_PAYMENTS_WEBHOOK_SECRET ??
    process.env.DODO_PAYMENTS_WEBHOOK_KEY;

  if (!secret) {
    webhookLog("[DODO_WEBHOOK]", "Webhook secret not configured (set DODO_WEBHOOK_SECRET or DODO_PAYMENTS_WEBHOOK_KEY)");
    return NextResponse.json(
      { error: "Webhook secret not configured" },
      { status: 500 },
    );
  }

  const webhook = new Webhook(secret);

  // Read raw body for signature verification
  const payload = await request.text();

  const signature = request.headers.get("webhook-signature") ?? "";
  const id = request.headers.get("webhook-id") ?? "";
  const timestamp = request.headers.get("webhook-timestamp") ?? "";

  try {
    await webhook.verify(payload, {
      "webhook-id": id,
      "webhook-signature": signature,
      "webhook-timestamp": timestamp,
    });
  } catch (error) {
    webhookLog("[DODO_WEBHOOK]", "Signature verification FAILED", { error: String(error) });
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }
  webhookLog("[DODO_WEBHOOK]", "Signature verified OK");

  let data: any;
  try {
    data = JSON.parse(payload);
  } catch (error) {
    webhookLog("[DODO_WEBHOOK]", "Parse JSON FAILED", { error: String(error) });
    return NextResponse.json(
      { error: "Invalid JSON payload" },
      { status: 400 },
    );
  }

  const eventType = (data?.type ?? data?.event_type) as string | undefined;
  const rawPaymentId = data?.data?.payment_id as string | undefined;
  const rawMetadata = data?.data?.metadata as
    | Record<string, unknown>
    | undefined;
  const dataObject = data?.data?.object as Record<string, unknown> | undefined;

  webhookLog("[DODO_WEBHOOK]", "Parsed body", {
    body_keys: Object.keys(data),
    data_keys: data?.data && typeof data.data === "object" ? Object.keys(data.data) : [],
    event_type: eventType,
    payment_id: rawPaymentId,
    has_metadata: !!rawMetadata,
    metadata_keys: rawMetadata ? Object.keys(rawMetadata) : [],
    has_data_object: !!dataObject,
    data_object_keys: dataObject ? Object.keys(dataObject) : [],
  });
  if (dataObject) {
    webhookLog("[DODO_WEBHOOK]", "data.data.object (payment) fields for product_id", {
      product_id: dataObject.product_id,
      product_cart_first: Array.isArray(dataObject.product_cart) ? dataObject.product_cart[0] : null,
      line_items_first: Array.isArray(dataObject.line_items) ? dataObject.line_items[0] : null,
    });
  }

  try {
    if (eventType === "payment.succeeded") {
      webhookLog("[DODO_WEBHOOK]", "Calling handlePaymentSucceeded");
      await handlePaymentSucceeded(data);
      webhookLog("[DODO_WEBHOOK]", "handlePaymentSucceeded returned");
    } else if (eventType === "payment.failed") {
      webhookLog("[DODO_WEBHOOK]", "Calling handlePaymentFailed");
      await handlePaymentFailed(data);
      webhookLog("[DODO_WEBHOOK]", "handlePaymentFailed returned");
    } else if (eventType === "refund.succeeded") {
      await handleRefundSucceeded(data);
    } else if (eventType === "subscription.cancelled") {
      webhookLog("[DODO_WEBHOOK]", "Calling handleSubscriptionCancelled");
      await handleSubscriptionCancelled(data);
      webhookLog("[DODO_WEBHOOK]", "handleSubscriptionCancelled returned");
    } else if (eventType === "subscription.failed") {
      webhookLog("[DODO_WEBHOOK]", "Calling handleSubscriptionFailed");
      await handleSubscriptionFailed(data);
      webhookLog("[DODO_WEBHOOK]", "handleSubscriptionFailed returned");
    } else if (eventType === "subscription.expired") {
      webhookLog("[DODO_WEBHOOK]", "Calling handleSubscriptionExpired");
      await handleSubscriptionExpired(data);
      webhookLog("[DODO_WEBHOOK]", "handleSubscriptionExpired returned");
    } else {
      webhookLog("[DODO_WEBHOOK]", "Ignored event type", { eventType });
    }
  } catch (error) {
    webhookLog("[DODO_WEBHOOK]", "Webhook handler THREW", { error: String(error), stack: (error as Error)?.stack, eventType });
    return NextResponse.json(
      { received: true, error: "handler_failed" },
      { status: 500 },
    );
  }

  webhookLog("[DODO_WEBHOOK]", "========== WEBHOOK REQUEST END ==========");
  return NextResponse.json({ received: true });
}

/** Subscription product ID env keys; if payment is for one of these, plan_type is "subs". */
const SUBSCRIPTION_PRODUCT_ENV_KEYS = [
  "NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER",
  "NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH",
  "NEXT_PUBLIC_DODO_PRODUCT_ID_PRO",
] as const;

const LTD_PRODUCT_ENV_KEY = "NEXT_PUBLIC_DODO_PRODUCT_ID";

/** Derive plan_type from Dodo product_id so we don't rely only on metadata. */
function getPlanTypeFromProductId(productId: string | undefined): "subs" | "ltd" {
  if (!productId || typeof productId !== "string") return "ltd";
  const ltdId = process.env[LTD_PRODUCT_ENV_KEY];
  if (ltdId && productId === ltdId) return "ltd";
  for (const key of SUBSCRIPTION_PRODUCT_ENV_KEYS) {
    if (process.env[key] === productId) return "subs";
  }
  return "ltd";
}

/** Deactivate all alerts for a user when their plan ends (defense in depth with RLS). */
async function deactivateAlertsForUser(userId: string): Promise<void> {
  const { error } = await supabaseServiceRole
    .from("alerts")
    .update({ is_active: false })
    .eq("user_id", userId);
  if (error) {
    webhookLog("[DODO_WEBHOOK]", "Failed to deactivate alerts for user", { userId, error: error.message });
  } else {
    webhookLog("[DODO_WEBHOOK]", "Deactivated all alerts for user", { userId });
  }
}

/** Map product_id to plan id stored in DB: subs_1, subs_2, subs_3. */
function getSubscriptionPlanIdFromProductId(
  productId: string | undefined,
): "subs_1" | "subs_2" | "subs_3" | null {
  if (!productId || typeof productId !== "string") return null;
  const starter = process.env.NEXT_PUBLIC_DODO_PRODUCT_ID_STARTER;
  const growth = process.env.NEXT_PUBLIC_DODO_PRODUCT_ID_GROWTH;
  const pro = process.env.NEXT_PUBLIC_DODO_PRODUCT_ID_PRO;
  webhookLog("[DODO_WEBHOOK]", "getSubscriptionPlanIdFromProductId: env vs productId", {
    productId,
    env_STARTER_set: !!starter,
    env_STARTER_equals: starter === productId,
    env_GROWTH_set: !!growth,
    env_GROWTH_equals: growth === productId,
    env_PRO_set: !!pro,
    env_PRO_equals: pro === productId,
  });
  if (starter === productId) return "subs_1";
  if (growth === productId) return "subs_2";
  if (pro === productId) return "subs_3";
  return null;
}

/**
 * Extract product_id from a payment object via product_cart.
 * Sentra: webhook payload is not guaranteed to match API; product_cart may be missing/empty (e.g. subscription payments).
 * When this returns undefined, we use GET /payments/{id}/line-items (official source).
 */
function getProductIdFromPayment(payment: Record<string, unknown>): string | undefined {
  const cart = payment.product_cart as Array<{ product_id?: string; quantity?: number }> | undefined;
  if (Array.isArray(cart) && cart[0]?.product_id && typeof cart[0].product_id === "string") {
    return cart[0].product_id;
  }
  return undefined;
}

/** Dodo base URL for API calls. */
function getDodoBaseUrl(): string {
  const dodoEnv = process.env.DODO_ENV;
  return dodoEnv && dodoEnv.toLowerCase() === "test"
    ? "https://test.dodopayments.com"
    : "https://live.dodopayments.com";
}

/** Fetch payment from Dodo API (GET /payments/{payment_id}). Webhook payload is not guaranteed to match. */
async function fetchPaymentFromDodo(
  paymentId: string,
): Promise<Record<string, unknown> | null> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) {
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentFromDodo: no API key");
    return null;
  }
  try {
    const url = `${getDodoBaseUrl()}/payments/${paymentId}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentFromDodo", { status: res.status, url });
    if (!res.ok) {
      webhookLog("[DODO_WEBHOOK]", "fetchPaymentFromDodo not OK", { status: res.status, body: await res.text() });
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (e) {
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentFromDodo error", { error: String(e) });
    return null;
  }
}

/**
 * Official way to get product_id when missing from webhook (Sentra/Dodo docs).
 * GET /payments/{payment_id}/line-items – canonical source for purchased product(s).
 * Docs only show { currency, items: [] }; PaymentLineItem schema not published.
 * Prefer product_id for plan mapping (Starter/Growth/Pro); items_id is internal identifier, use only as fallback.
 */
async function fetchPaymentLineItems(
  paymentId: string,
): Promise<{ product_id: string | undefined; firstItem: unknown }> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) {
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentLineItems: no API key");
    return { product_id: undefined, firstItem: null };
  }
  try {
    const url = `${getDodoBaseUrl()}/payments/${paymentId}/line-items`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentLineItems", { status: res.status, url });
    if (!res.ok) {
      webhookLog("[DODO_WEBHOOK]", "fetchPaymentLineItems not OK", { status: res.status, body: await res.text() });
      return { product_id: undefined, firstItem: null };
    }
    const data = (await res.json()) as { items?: Array<Record<string, unknown>> };
    const first = Array.isArray(data.items) && data.items[0] ? data.items[0] : null;
    const productId =
      (first?.product_id as string) || (first?.items_id as string);
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentLineItems result", {
      firstItem: first,
      product_id: productId || null,
      used_product_id_field: !!first?.product_id,
    });
    return {
      product_id: typeof productId === "string" && productId ? productId : undefined,
      firstItem: first ?? null,
    };
  } catch (e) {
    webhookLog("[DODO_WEBHOOK]", "fetchPaymentLineItems error", { error: String(e) });
    return { product_id: undefined, firstItem: null };
  }
}

/**
 * For subscription payments when line-items don't have product_id: get product from subscription.
 * Sentra: use subscription_id then map via subscription/product mapping.
 * GET /subscriptions/{subscription_id} – try to read product_id from response (schema not confirmed in MCP).
 */
async function fetchSubscriptionProductId(
  subscriptionId: string,
): Promise<string | undefined> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) return undefined;
  try {
    const url = `${getDodoBaseUrl()}/subscriptions/${subscriptionId}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionProductId", { status: res.status, subscriptionId });
    if (!res.ok) return undefined;
    const sub = (await res.json()) as Record<string, unknown>;
    const productId =
      (sub.product_id as string) ||
      (sub.product as string) ||
      ((sub.plan as Record<string, unknown>)?.product_id as string);
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionProductId result", {
      subscription_keys: Object.keys(sub),
      product_id: productId || null,
    });
    return typeof productId === "string" && productId ? productId : undefined;
  } catch (e) {
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionProductId error", { error: String(e) });
    return undefined;
  }
}

/**
 * Fetch full subscription details from Dodo API.
 * Returns subscription_id, next_billing_date, status, cancel_at_next_billing_date, etc.
 */
async function fetchSubscriptionDetails(
  subscriptionId: string,
): Promise<{
  subscription_id?: string;
  next_billing_date?: string;
  previous_billing_date?: string;
  status?: string;
  cancel_at_next_billing_date?: boolean;
  product_id?: string;
} | null> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) {
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionDetails: no API key");
    return null;
  }
  try {
    const url = `${getDodoBaseUrl()}/subscriptions/${subscriptionId}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionDetails", { status: res.status, subscriptionId });
    if (!res.ok) {
      webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionDetails not OK", { status: res.status, body: await res.text() });
      return null;
    }
    const sub = (await res.json()) as Record<string, unknown>;
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionDetails result", {
      subscription_id: sub.subscription_id,
      next_billing_date: sub.next_billing_date,
      status: sub.status,
      cancel_at_next_billing_date: sub.cancel_at_next_billing_date,
    });
    return {
      subscription_id: sub.subscription_id as string | undefined,
      next_billing_date: sub.next_billing_date as string | undefined,
      previous_billing_date: sub.previous_billing_date as string | undefined,
      status: sub.status as string | undefined,
      cancel_at_next_billing_date: sub.cancel_at_next_billing_date as boolean | undefined,
      product_id: (sub.product_id as string) || undefined,
    };
  } catch (e) {
    webhookLog("[DODO_WEBHOOK]", "fetchSubscriptionDetails error", { error: String(e) });
    return null;
  }
}

/**
 * Cap active alerts for subs_1 users: if they have more than maxActive active subreddits,
 * deactivate the extras (set is_active = false) so only the first maxActive remain.
 * Keeps the same subreddits deterministically by ordering by id.
 */
async function capActiveAlertsForSubs1(
  userId: string,
  maxActive: number = PLAN_LIMITS_CONFIG.starter.subreddits,
): Promise<void> {
  const { data: activeAlerts, error } = await supabaseServiceRole
    .from("alerts")
    .select("id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("id", { ascending: true });

  if (error) {
    webhookLog("[DODO_WEBHOOK]", "capActiveAlertsForSubs1: fetch failed", {
      userId,
      error: error.message,
    });
    return;
  }

  if (!activeAlerts || activeAlerts.length <= maxActive) {
    webhookLog("[DODO_WEBHOOK]", "capActiveAlertsForSubs1: no cap needed", {
      userId,
      activeCount: activeAlerts?.length ?? 0,
    });
    return;
  }

  const excessIds = activeAlerts.slice(maxActive).map((a) => a.id);
  const { error: updateError } = await supabaseServiceRole
    .from("alerts")
    .update({ is_active: false })
    .in("id", excessIds);

  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "capActiveAlertsForSubs1: deactivate failed", {
      userId,
      excessCount: excessIds.length,
      error: updateError.message,
    });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "capActiveAlertsForSubs1: capped alerts", {
    userId,
    kept: maxActive,
    deactivated: excessIds.length,
  });
}

/**
 * Set user_billing to paid state. Tries UPDATE first (so existing trial row is updated), then INSERT if no row exists.
 * Returns error message string or null on success.
 */
async function upsertUserBillingPaid(
  userId: string,
  payload: Record<string, unknown>,
): Promise<string | null> {
  webhookLog("[DODO_WEBHOOK]", "upsertUserBillingPaid START", {
    userId,
    payload_keys: Object.keys(payload),
    plan_type: payload.plan_type,
    status: payload.status,
    subscription_tier: payload.subscription_tier,
    full_payload: payload,
  });

  const { data: updated, error: updateError } = await supabaseServiceRole
    .from("user_billing")
    .update({
      email: payload.email,
      plan_type: payload.plan_type,
      status: "active",
      dodo_payment_id: payload.dodo_payment_id,
      dodo_checkout_session_id: payload.dodo_checkout_session_id,
      subscription_started_at: payload.subscription_started_at,
      ...(payload.subscription_tier != null ? {
        subscription_tier: payload.subscription_tier,
      } : {}),
      ...(payload.trial_started_at ? {
        trial_started_at: payload.trial_started_at,
      } : {}),
      ...(payload.dodo_subscription_id ? {
        dodo_subscription_id: payload.dodo_subscription_id,
      } : {}),
      ...(payload.subscription_period_ends_at ? {
        subscription_period_ends_at: payload.subscription_period_ends_at,
      } : {}),
    })
    .eq("user_id", userId)
    .select("user_id");

  webhookLog("[DODO_WEBHOOK]", "UPDATE result", {
    updateError: updateError?.message ?? null,
    updated_count: updated?.length ?? 0,
    updated_rows: updated,
  });

  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "UPDATE failed", { error: updateError.message });
    return `update error: ${updateError.message}`;
  }

  if (updated && updated.length > 0) {
    webhookLog("[DODO_WEBHOOK]", "upsertUserBillingPaid OK (updated existing row)");
    return null;
  }

  webhookLog("[DODO_WEBHOOK]", "No row updated, doing INSERT", { payload_keys: Object.keys(payload), subscription_tier: payload.subscription_tier });
  const { error: insertError } = await supabaseServiceRole
    .from("user_billing")
    .insert({
      user_id: userId,
      ...payload,
    });

  webhookLog("[DODO_WEBHOOK]", "INSERT result", {
    insertError: insertError?.message ?? null,
  });

  if (insertError) {
    webhookLog("[DODO_WEBHOOK]", "INSERT failed", { error: insertError.message });
    return `insert error: ${insertError.message}`;
  }
  webhookLog("[DODO_WEBHOOK]", "upsertUserBillingPaid OK (inserted new row)");
  return null;
}

/** Fetch checkout session from Dodo (undocumented fallback; line-items is canonical per Sentra). */
async function fetchCheckoutSession(
  checkoutSessionId: string,
): Promise<Record<string, unknown> | null> {
  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  if (!apiKey) return null;
  const baseUrl = getDodoBaseUrl();
  try {
    let res = await fetch(`${baseUrl}/checkouts/${checkoutSessionId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) {
      res = await fetch(`${baseUrl}/checkout_sessions/${checkoutSessionId}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
    }
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Fetch checkout session from Dodo to get metadata when payment object doesn't include it. */
async function fetchCheckoutSessionMetadata(
  checkoutSessionId: string,
): Promise<Record<string, unknown> | null> {
  const session = await fetchCheckoutSession(checkoutSessionId);
  if (!session) {
    webhookLog("[DODO_WEBHOOK]", "fetchCheckoutSessionMetadata: fetch failed");
    return null;
  }
  const meta = (session.metadata ?? null) as Record<string, unknown> | null;
  webhookLog("[DODO_WEBHOOK]", "fetchCheckoutSessionMetadata got metadata", { keys: meta ? Object.keys(meta) : null });
  return meta;
}

/** Get product_id from checkout session (session has product_cart from when we created it). */
async function getProductIdFromCheckoutSession(
  checkoutSessionId: string,
): Promise<string | undefined> {
  const session = await fetchCheckoutSession(checkoutSessionId);
  if (!session) {
    webhookLog("[DODO_WEBHOOK]", "getProductIdFromCheckoutSession: no session");
    return undefined;
  }
  const productId = getProductIdFromPayment(session);
  webhookLog("[DODO_WEBHOOK]", "getProductIdFromCheckoutSession", {
    session_keys: Object.keys(session),
    product_cart_0: Array.isArray(session.product_cart) ? (session.product_cart as unknown[])[0] : null,
    productId,
  });
  return productId;
}

async function handlePaymentSucceeded(event: any) {
  webhookLog("[DODO_WEBHOOK]", "handlePaymentSucceeded START");
  const fromObject = !!event?.data?.object;
  const payment =
    (event?.data?.object ?? event?.data) as
      | {
          payment_id?: string;
          checkout_session_id?: string;
          metadata?: Record<string, unknown>;
          product_id?: string;
          product_cart?: Array<{ product_id?: string }>;
          line_items?: Array<{ product_id?: string }>;
          subscription_id?: string;
        }
      | undefined;

  webhookLog("[DODO_WEBHOOK]", "Payment source", {
    from_data_object: fromObject,
    payment_keys: payment ? Object.keys(payment) : [],
    payment_id: payment?.payment_id,
    checkout_session_id: payment?.checkout_session_id,
    payment_product_id: payment?.product_id,
    payment_product_cart_0: payment?.product_cart?.[0],
    payment_line_items_0: payment?.line_items?.[0],
  });

  if (!payment) {
    webhookLog("[DODO_WEBHOOK]", "No payment payload, exiting");
    return;
  }

  let metadata = (payment.metadata ?? {}) as Record<string, unknown>;
  let supabaseUserId = metadata.supabase_user_id as string | undefined;
  let supabaseUserEmail = metadata.supabase_user_email as string | undefined;
  let planTypeFromCheckout = metadata.plan_type as string | undefined;

  webhookLog("[DODO_WEBHOOK]", "From payment.metadata", {
    metadata_keys: Object.keys(metadata),
    supabase_user_id: supabaseUserId ?? "(missing)",
    plan_type: planTypeFromCheckout ?? "(missing)",
  });

  const dodoPaymentId = payment.payment_id as string | undefined;
  const checkoutSessionId = payment.checkout_session_id as string | undefined;

  if (
    (!supabaseUserId || planTypeFromCheckout === undefined) &&
    checkoutSessionId
  ) {
    webhookLog("[DODO_WEBHOOK]", "Fetching checkout session for metadata", { checkoutSessionId });
    const sessionMeta = await fetchCheckoutSessionMetadata(checkoutSessionId);
    if (sessionMeta) {
      webhookLog("[DODO_WEBHOOK]", "Using metadata from checkout session", {
        session_id: checkoutSessionId,
        keys: Object.keys(sessionMeta),
        supabase_user_id: sessionMeta.supabase_user_id ?? "(missing)",
        plan_type: sessionMeta.plan_type ?? "(missing)",
      });
      metadata = { ...metadata, ...sessionMeta };
      supabaseUserId = (supabaseUserId ?? sessionMeta.supabase_user_id) as
        | string
        | undefined;
      supabaseUserEmail = (supabaseUserEmail ??
        sessionMeta.supabase_user_email) as string | undefined;
      if (planTypeFromCheckout === undefined && sessionMeta.plan_type) {
        planTypeFromCheckout = sessionMeta.plan_type as string;
      }
    } else {
      webhookLog("[DODO_WEBHOOK]", "No metadata from checkout session");
    }
  }

  // Resolve product_id: webhook payload is not guaranteed to match API (Sentra). product_cart may be missing for subscriptions.
  let productId = getProductIdFromPayment(payment as Record<string, unknown>);
  webhookLog("[DODO_WEBHOOK]", "productId from payment (product_cart)", { productId });
  let fetchedPayment: Record<string, unknown> | null = null;
  if (!productId && dodoPaymentId) {
    fetchedPayment = await fetchPaymentFromDodo(dodoPaymentId);
    if (fetchedPayment) {
      productId = getProductIdFromPayment(fetchedPayment);
      webhookLog("[DODO_WEBHOOK]", "productId from GET /payments (product_cart)", {
        productId,
        fetched_product_cart_0: (fetchedPayment.product_cart as unknown[])?.[0],
      });
    }
    if (!productId) {
      webhookLog("[DODO_WEBHOOK]", "Using official GET /payments/{id}/line-items (Sentra)", { dodoPaymentId });
      const { product_id: lineItemProductId } = await fetchPaymentLineItems(dodoPaymentId);
      productId = lineItemProductId;
    }
    if (!productId) {
      const subscriptionId = (fetchedPayment?.subscription_id ?? payment.subscription_id) as string | undefined;
      if (subscriptionId) {
        webhookLog("[DODO_WEBHOOK]", "product_id absent in line items; trying subscription (Sentra)", { subscriptionId });
        productId = await fetchSubscriptionProductId(subscriptionId);
      }
    }
    if (!productId && checkoutSessionId) {
      webhookLog("[DODO_WEBHOOK]", "productId still null, trying checkout session fallback", { checkoutSessionId });
      productId = await getProductIdFromCheckoutSession(checkoutSessionId);
    }
    if (!productId) {
      webhookLog("[DODO_WEBHOOK]", "productId still null after payment, line-items, subscription, and checkout session");
    }
  }
  const planTypeFromProduct = getPlanTypeFromProductId(productId);
  const planType =
    planTypeFromCheckout === "subs"
      ? "subs"
      : planTypeFromProduct === "subs"
        ? "subs"
        : "ltd";
  const subscriptionTier =
    planType === "subs" ? getSubscriptionPlanIdFromProductId(productId) : null;
  // Save specific tier in plan_type when known (subs_1/subs_2/subs_3); otherwise keep "subs".
  const planTypeToSave: string =
    planType === "subs" && subscriptionTier ? subscriptionTier : planType;

  webhookLog("[DODO_WEBHOOK]", "Resolved (planType + subscription_tier)", {
    has_supabase_user_id: !!supabaseUserId,
    supabase_user_id: supabaseUserId ?? "(none)",
    planTypeFromCheckout,
    planTypeFromProduct,
    planType,
    planTypeToSave,
    subscription_tier: subscriptionTier ?? "(NULL - fix env product IDs or productId extraction)",
    productId: productId ?? null,
    dodoPaymentId,
  });

  if (supabaseUserId) {
    webhookLog("[DODO_WEBHOOK]", ">>> TAKING LOGGED-IN PATH", { user_id: supabaseUserId });
    // Logged-in user: attribute payment to existing account. Preserve trial_started_at if they converted from trial.
    const { data: existingRow } = await supabaseServiceRole
      .from("user_billing")
      .select("trial_started_at")
      .eq("user_id", supabaseUserId)
      .maybeSingle();

    const payload: Record<string, unknown> = {
      user_id: supabaseUserId,
      email: supabaseUserEmail ?? null,
      plan_type: planTypeToSave,
      status: "active",
      dodo_payment_id: dodoPaymentId ?? null,
      dodo_checkout_session_id: checkoutSessionId ?? null,
      subscription_started_at: new Date().toISOString(),
    };
    if (subscriptionTier) payload.subscription_tier = subscriptionTier;
    if (existingRow?.trial_started_at) {
      payload.trial_started_at = existingRow.trial_started_at;
    }

    // For subscription payments, fetch subscription details to get period end date
    const subscriptionId = (fetchedPayment?.subscription_id ?? payment.subscription_id) as string | undefined;
    if (subscriptionId && planType === "subs") {
      webhookLog("[DODO_WEBHOOK]", "Fetching subscription details for period tracking", { subscriptionId });
      const subDetails = await fetchSubscriptionDetails(subscriptionId);
      if (subDetails) {
        payload.dodo_subscription_id = subscriptionId;
        if (subDetails.next_billing_date) {
          payload.subscription_period_ends_at = subDetails.next_billing_date;
        }
        webhookLog("[DODO_WEBHOOK]", "Subscription details fetched", {
          subscription_id: subscriptionId,
          next_billing_date: subDetails.next_billing_date,
          status: subDetails.status,
        });
      }
    }

    webhookLog("[DODO_WEBHOOK]", "Logged-in path: payload before upsertUserBillingPaid", payload);

    const err = await upsertUserBillingPaid(supabaseUserId, payload);
    if (err) {
      webhookLog("[DODO_WEBHOOK]", "Failed to save paid state (logged-in)", { error: err });
    } else {
      webhookLog("[DODO_WEBHOOK]", "user_billing updated to paid (logged-in)", {
        user_id: supabaseUserId,
        plan_type: planTypeToSave,
        subscription_tier: subscriptionTier,
      });
      if (planTypeToSave === "subs_1") {
        await capActiveAlertsForSubs1(supabaseUserId);
      }
    }
    return;
  }

  webhookLog("[DODO_WEBHOOK]", ">>> TAKING GUEST PATH (no supabase_user_id)");
  if (!dodoPaymentId) {
    webhookLog("[DODO_WEBHOOK]", "GUEST path: missing payment_id, EXIT");
    return;
  }

  const apiKey = process.env.DODO_PAYMENTS_API_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!apiKey) {
    webhookLog("[DODO_WEBHOOK]", "GUEST: DODO_PAYMENTS_API_KEY not set");
    return;
  }

  const dodoBaseUrl = getDodoBaseUrl();

  let paymentDetails: {
    customer?: { email?: string };
    billing?: { email?: string };
    [k: string]: unknown;
  };
  try {
    webhookLog("[DODO_WEBHOOK]", "GUEST: Fetching payment from Dodo", { dodoPaymentId });
    const res = await fetch(`${dodoBaseUrl}/payments/${dodoPaymentId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    webhookLog("[DODO_WEBHOOK]", "GUEST: Dodo GET payment response", { status: res.status });
    if (!res.ok) {
      const text = await res.text();
      webhookLog("[DODO_WEBHOOK]", "GUEST: Dodo GET payment failed", { status: res.status, body: text });
      return;
    }
    paymentDetails = (await res.json()) as typeof paymentDetails;
    webhookLog("[DODO_WEBHOOK]", "GUEST: payment details keys", { keys: Object.keys(paymentDetails) });
  } catch (err) {
    webhookLog("[DODO_WEBHOOK]", "GUEST: Failed to fetch payment", { error: String(err) });
    return;
  }

  const email =
    (paymentDetails.customer?.email as string | undefined) ||
    (paymentDetails.billing?.email as string | undefined) ||
    (paymentDetails.customer_email as string | undefined) ||
    undefined;
  if (
    !email ||
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    webhookLog("[DODO_WEBHOOK]", "GUEST: No valid email in payment, EXIT", {
      payment_id: dodoPaymentId,
      email: email ?? "(empty)",
    });
    return;
  }
  webhookLog("[DODO_WEBHOOK]", "GUEST: Resolved email", { email });

  let userId: string;
  const { data: inviteData, error: inviteError } =
    await supabaseServiceRole.auth.admin.inviteUserByEmail(email, {
      redirectTo: siteUrl ? `${siteUrl}/dashboard` : undefined,
    });
  if (!inviteError && inviteData?.user?.id) {
    userId = inviteData.user.id;
    webhookLog("[DODO_WEBHOOK]", "GUEST: Created new user via invite", { email, user_id: userId });
  } else {
    const msg = inviteError?.message ?? "";
    const alreadyExists = /already|registered|exists/i.test(msg);
    webhookLog("[DODO_WEBHOOK]", "GUEST: invite result", {
      error: inviteError?.message,
      alreadyExists,
    });
    if (alreadyExists) {
      const { data: rpcData, error: rpcError } = await supabaseServiceRole.rpc(
        "get_auth_user_id_by_email",
        { user_email: email },
      );
      webhookLog("[DODO_WEBHOOK]", "GUEST: get_auth_user_id_by_email", {
        rpcError: rpcError?.message ?? null,
        userId: rpcData ?? null,
      });
      if (rpcError || rpcData == null) {
        webhookLog("[DODO_WEBHOOK]", "GUEST: get_auth_user_id_by_email FAILED, EXIT", { rpcError: rpcError?.message });
        return;
      }
      userId = rpcData as string;
      webhookLog("[DODO_WEBHOOK]", "GUEST: Found existing user", { email, user_id: userId });
    } else {
      webhookLog("[DODO_WEBHOOK]", "GUEST: inviteUserByEmail failed, EXIT", { error: inviteError?.message });
      return;
    }
  }

  // Preserve trial_started_at if this guest was an existing trial user (converted to paid).
  const { data: existingGuestRow } = await supabaseServiceRole
    .from("user_billing")
    .select("trial_started_at")
    .eq("user_id", userId)
    .maybeSingle();

  const guestPayload: Record<string, unknown> = {
    user_id: userId,
    email,
    plan_type: planTypeToSave,
    status: "active",
    dodo_payment_id: dodoPaymentId,
    dodo_checkout_session_id: checkoutSessionId ?? null,
    subscription_started_at: new Date().toISOString(),
  };
  if (subscriptionTier) guestPayload.subscription_tier = subscriptionTier;
  if (existingGuestRow?.trial_started_at) {
    guestPayload.trial_started_at = existingGuestRow.trial_started_at;
  }

  // For subscription payments, fetch subscription details to get period end date
  const guestSubscriptionId = (paymentDetails.subscription_id) as string | undefined;
  if (guestSubscriptionId && planType === "subs") {
    webhookLog("[DODO_WEBHOOK]", "GUEST: Fetching subscription details for period tracking", { subscriptionId: guestSubscriptionId });
    const subDetails = await fetchSubscriptionDetails(guestSubscriptionId);
    if (subDetails) {
      guestPayload.dodo_subscription_id = guestSubscriptionId;
      if (subDetails.next_billing_date) {
        guestPayload.subscription_period_ends_at = subDetails.next_billing_date;
      }
      webhookLog("[DODO_WEBHOOK]", "GUEST: Subscription details fetched", {
        subscription_id: guestSubscriptionId,
        next_billing_date: subDetails.next_billing_date,
        status: subDetails.status,
      });
    }
  }

  webhookLog("[DODO_WEBHOOK]", "GUEST: Calling upsertUserBillingPaid", {
    userId,
    plan_type: planTypeToSave,
    subscription_tier: guestPayload.subscription_tier,
    has_trial_started_at: !!guestPayload.trial_started_at,
    guestPayload,
  });
  const err = await upsertUserBillingPaid(userId, guestPayload);
  if (err) {
    webhookLog("[DODO_WEBHOOK]", "Failed to save paid state (guest)", {
      error: err,
      user_id: userId,
      email,
    });
  } else {
    webhookLog("[DODO_WEBHOOK]", "user_billing updated to paid (guest)", {
      user_id: userId,
      email,
      plan_type: planTypeToSave,
      subscription_tier: guestPayload.subscription_tier,
    });
    if (planTypeToSave === "subs_1") {
      await capActiveAlertsForSubs1(userId);
    }
  }
}

async function handleRefundSucceeded(event: any) {
  const refund = event?.data;
  if (!refund) {
    webhookLog("[DODO_WEBHOOK]", "refund.succeeded webhook without data payload");
    return;
  }
  const paymentId = refund.payment_id as string | undefined;
  if (!paymentId) {
    webhookLog("[DODO_WEBHOOK]", "refund.succeeded webhook missing payment_id");
    return;
  }
  const { data: row, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("user_id")
    .eq("dodo_payment_id", paymentId)
    .maybeSingle();
  if (fetchError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to find user_billing for refund", { error: fetchError.message });
    return;
  }
  if (!row) {
    webhookLog("[DODO_WEBHOOK]", "No user_billing row found for refunded payment_id", { paymentId });
    return;
  }
  const { error: updateError } = await supabaseServiceRole
    .from("user_billing")
    .update({ status: "canceled" })
    .eq("user_id", row.user_id);
  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to update user_billing status to canceled", { error: updateError.message });
  } else {
    await deactivateAlertsForUser(row.user_id);
  }
}

async function handlePaymentFailed(event: any) {
  webhookLog("[DODO_WEBHOOK]", "handlePaymentFailed START");
  const payment = event?.data?.object ?? event?.data;
  if (!payment) {
    webhookLog("[DODO_WEBHOOK]", "payment.failed webhook without data payload");
    return;
  }

  const subscriptionId = payment.subscription_id as string | undefined;
  if (!subscriptionId) {
    webhookLog("[DODO_WEBHOOK]", "payment.failed webhook missing subscription_id", { payment_keys: Object.keys(payment) });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Looking up user by subscription_id", { subscriptionId });
  const { data: row, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("user_id, status")
    .eq("dodo_subscription_id", subscriptionId)
    .maybeSingle();

  if (fetchError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to find user_billing for failed payment", { error: fetchError.message });
    return;
  }
  if (!row) {
    webhookLog("[DODO_WEBHOOK]", "No user_billing row found for subscription_id", { subscriptionId });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Setting status to past_due", { user_id: row.user_id, old_status: row.status });
  const { error: updateError } = await supabaseServiceRole
    .from("user_billing")
    .update({ status: "past_due" })
    .eq("user_id", row.user_id);

  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to update user_billing status to past_due", { error: updateError.message });
  } else {
    webhookLog("[DODO_WEBHOOK]", "Successfully set status to past_due", { user_id: row.user_id });
    await deactivateAlertsForUser(row.user_id);
  }
}

async function handleSubscriptionCancelled(event: any) {
  webhookLog("[DODO_WEBHOOK]", "handleSubscriptionCancelled START");
  const subscription = event?.data?.object ?? event?.data;
  if (!subscription) {
    webhookLog("[DODO_WEBHOOK]", "subscription.cancelled webhook without data payload");
    return;
  }

  const subscriptionId = subscription.subscription_id as string | undefined;
  if (!subscriptionId) {
    webhookLog("[DODO_WEBHOOK]", "subscription.cancelled webhook missing subscription_id", { subscription_keys: Object.keys(subscription) });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Looking up user by subscription_id", { subscriptionId });
  const { data: row, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("user_id, status, subscription_period_ends_at")
    .eq("dodo_subscription_id", subscriptionId)
    .maybeSingle();

  if (fetchError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to find user_billing for cancelled subscription", { error: fetchError.message });
    return;
  }
  if (!row) {
    webhookLog("[DODO_WEBHOOK]", "No user_billing row found for subscription_id", { subscriptionId });
    return;
  }

  const cancelAtNextBilling = subscription.cancel_at_next_billing_date as boolean | undefined;
  
  if (cancelAtNextBilling) {
    webhookLog("[DODO_WEBHOOK]", "Subscription cancelled at period end, keeping access until period ends", { 
      user_id: row.user_id, 
      period_ends_at: row.subscription_period_ends_at 
    });
    const { error: updateError } = await supabaseServiceRole
      .from("user_billing")
      .update({ status: "canceled_at_period_end" })
      .eq("user_id", row.user_id);

    if (updateError) {
      webhookLog("[DODO_WEBHOOK]", "Failed to update status to canceled_at_period_end", { error: updateError.message });
    } else {
      webhookLog("[DODO_WEBHOOK]", "Successfully set status to canceled_at_period_end", { user_id: row.user_id });
    }
  } else {
    webhookLog("[DODO_WEBHOOK]", "Subscription cancelled immediately", { user_id: row.user_id });
    const { error: updateError } = await supabaseServiceRole
      .from("user_billing")
      .update({ 
        status: "canceled",
        subscription_period_ends_at: null 
      })
      .eq("user_id", row.user_id);

    if (updateError) {
      webhookLog("[DODO_WEBHOOK]", "Failed to update status to canceled", { error: updateError.message });
    } else {
      webhookLog("[DODO_WEBHOOK]", "Successfully set status to canceled", { user_id: row.user_id });
      await deactivateAlertsForUser(row.user_id);
    }
  }
}

async function handleSubscriptionFailed(event: any) {
  webhookLog("[DODO_WEBHOOK]", "handleSubscriptionFailed START");
  const subscription = event?.data?.object ?? event?.data;
  if (!subscription) {
    webhookLog("[DODO_WEBHOOK]", "subscription.failed webhook without data payload");
    return;
  }

  const subscriptionId = subscription.subscription_id as string | undefined;
  if (!subscriptionId) {
    webhookLog("[DODO_WEBHOOK]", "subscription.failed webhook missing subscription_id", { subscription_keys: Object.keys(subscription) });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Looking up user by subscription_id", { subscriptionId });
  const { data: row, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("user_id, status")
    .eq("dodo_subscription_id", subscriptionId)
    .maybeSingle();

  if (fetchError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to find user_billing for failed subscription", { error: fetchError.message });
    return;
  }
  if (!row) {
    webhookLog("[DODO_WEBHOOK]", "No user_billing row found for subscription_id", { subscriptionId });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Setting status to past_due", { user_id: row.user_id, old_status: row.status });
  const { error: updateError } = await supabaseServiceRole
    .from("user_billing")
    .update({ status: "past_due" })
    .eq("user_id", row.user_id);

  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to update user_billing status to past_due", { error: updateError.message });
  } else {
    webhookLog("[DODO_WEBHOOK]", "Successfully set status to past_due", { user_id: row.user_id });
    await deactivateAlertsForUser(row.user_id);
  }
}

async function handleSubscriptionExpired(event: any) {
  webhookLog("[DODO_WEBHOOK]", "handleSubscriptionExpired START");
  const subscription = event?.data?.object ?? event?.data;
  if (!subscription) {
    webhookLog("[DODO_WEBHOOK]", "subscription.expired webhook without data payload");
    return;
  }

  const subscriptionId = subscription.subscription_id as string | undefined;
  if (!subscriptionId) {
    webhookLog("[DODO_WEBHOOK]", "subscription.expired webhook missing subscription_id", { subscription_keys: Object.keys(subscription) });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Looking up user by subscription_id", { subscriptionId });
  const { data: row, error: fetchError } = await supabaseServiceRole
    .from("user_billing")
    .select("user_id, status")
    .eq("dodo_subscription_id", subscriptionId)
    .maybeSingle();

  if (fetchError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to find user_billing for expired subscription", { error: fetchError.message });
    return;
  }
  if (!row) {
    webhookLog("[DODO_WEBHOOK]", "No user_billing row found for subscription_id", { subscriptionId });
    return;
  }

  webhookLog("[DODO_WEBHOOK]", "Setting status to canceled and clearing period end", { user_id: row.user_id, old_status: row.status });
  const { error: updateError } = await supabaseServiceRole
    .from("user_billing")
    .update({ 
      status: "canceled",
      subscription_period_ends_at: null 
    })
    .eq("user_id", row.user_id);

  if (updateError) {
    webhookLog("[DODO_WEBHOOK]", "Failed to update user_billing status to canceled", { error: updateError.message });
  } else {
    webhookLog("[DODO_WEBHOOK]", "Successfully set status to canceled", { user_id: row.user_id });
    await deactivateAlertsForUser(row.user_id);
  }
}
