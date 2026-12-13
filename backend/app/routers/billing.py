"""Stripe subscriptions. Every paid path is disabled until all four Stripe settings exist."""
import json
import logging

import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select

from ..config import PLANS, get_settings
from ..db import Session, get_db
from ..models import User
from ..security import current_user

router = APIRouter(prefix="/api/billing")
log = logging.getLogger("textpure.billing")


class Checkout(BaseModel):
    plan: str


def _client() -> "stripe.StripeClient":
    if not get_settings().billing_enabled:
        raise HTTPException(503, "Payments are not set up on this server.")
    return stripe.StripeClient(get_settings().stripe_secret_key)


def _price_to_plan() -> dict:
    settings = get_settings()
    return {settings.stripe_price_pro: "pro", settings.stripe_price_business: "business"}


def cancel_subscription(user: User) -> None:
    """Called before an account is deleted, so the customer is not billed afterwards."""
    if not user.stripe_subscription_id:
        return
    try:
        _client().v1.subscriptions.cancel(user.stripe_subscription_id)
    except stripe.InvalidRequestError:
        log.info("subscription already cancelled")
    except (stripe.StripeError, HTTPException):
        raise HTTPException(502, "Could not cancel your subscription, so the account was kept. Try again.") from None


@router.get("/plans")
def plans():
    return {"billing_enabled": get_settings().billing_enabled,
            "plans": [{"id": key, **value} for key, value in PLANS.items()]}


@router.post("/checkout")
def checkout(body: Checkout, user: User = Depends(current_user)):
    client = _client()
    price = {plan: price for price, plan in _price_to_plan().items()}.get(body.plan)
    if not price:
        raise HTTPException(400, "Choose the Pro or Business plan.")
    if user.stripe_subscription_id:
        raise HTTPException(409, "You already subscribe. Use Manage billing to change plans.")
    app_url = get_settings().app_url.rstrip("/")
    params = {
        "mode": "subscription",
        "line_items": [{"price": price, "quantity": 1}],
        "client_reference_id": user.id,
        "success_url": f"{app_url}/dashboard?checkout=success",
        "cancel_url": f"{app_url}/pricing",
    }
    if user.stripe_customer_id:
        params["customer"] = user.stripe_customer_id
    else:
        params["customer_email"] = user.email
    try:
        return {"url": client.v1.checkout.sessions.create(params).url}
    except stripe.StripeError:
        raise HTTPException(502, "Stripe could not start checkout. Try again.") from None


@router.post("/portal")
def portal(user: User = Depends(current_user)):
    client = _client()
    if not user.stripe_customer_id:
        raise HTTPException(400, "There is no billing account yet.")
    try:
        session = client.v1.billing_portal.sessions.create(
            {"customer": user.stripe_customer_id, "return_url": f"{get_settings().app_url.rstrip('/')}/dashboard"})
    except stripe.StripeError:
        raise HTTPException(502, "Stripe could not open the billing portal. Try again.") from None
    return {"url": session.url}


@router.post("/webhook")
async def webhook(request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.billing_enabled:
        raise HTTPException(503, "Payments are not set up on this server.")
    payload = (await request.body()).decode("utf-8", "replace")
    try:
        stripe.WebhookSignature.verify_header(payload, request.headers.get("stripe-signature", ""),
                                              settings.stripe_webhook_secret, tolerance=300)
        event = json.loads(payload)
        kind, item = event["type"], event["data"]["object"]
    except (stripe.SignatureVerificationError, ValueError, KeyError, TypeError):
        raise HTTPException(400, "Invalid webhook.") from None

    if kind == "checkout.session.completed":
        user = db.get(User, item.get("client_reference_id") or "")
        if user:
            user.stripe_customer_id = item.get("customer")
            user.stripe_subscription_id = item.get("subscription")
    elif kind.startswith("customer.subscription."):
        user = db.scalar(select(User).where(User.stripe_customer_id == item.get("customer")))
        if user:
            prices = [entry["price"]["id"] for entry in item.get("items", {}).get("data", [])]
            plan = next((_price_to_plan()[p] for p in prices if p in _price_to_plan()), None)
            if kind == "customer.subscription.deleted" or item.get("status") in ("canceled", "unpaid",
                                                                                 "incomplete_expired"):
                user.plan, user.stripe_subscription_id = "free", None
            elif item.get("status") in ("active", "trialing") and plan:
                user.plan, user.stripe_subscription_id = plan, item.get("id")
    db.commit()
    return {"received": True}
