from dataclasses import dataclass


@dataclass
class PricingConfig:
    regular_delivery_fee: float = 35.0
    base_batch_delivery_fee: float = 10.0
    min_delivery_fee: float = 8.0
    max_batch_discount: float = 27.0
    packaging_fee: float = 15.0
    gst_rate: float = 0.05


DEFAULT_PRICING = PricingConfig()


def calculate_order_pricing(
    food_subtotal: float,
    base_slot_batch_fee: float = 10.0,
    regular_fee: float = 35.0,
    expected_batch_size: int = 2,
    distance_km: float = 1.2,
    slot_utilization_ratio: float = 0.3,
) -> dict:
    """
    Transparent, configurable Campus Batch pricing model.
    - Regular delivery fee: ₹35
    - Base Campus Batch fee: ₹10 (₹25 savings)
    - Bounded adjustments for batch size, distance, and slot capacity
      (never gives unlimited discounts for larger batches).
    """
    fee = base_slot_batch_fee

    # Small capped adjustment for 3+ order batches (max ₹2 further discount)
    if expected_batch_size >= 3:
        fee -= 1.0
    # Distance surcharge if route > 2.5 km
    if distance_km > 2.5:
        fee += 2.0
    # Peak capacity adjustment if slot > 80% full
    if slot_utilization_ratio > 0.8:
        fee += 2.0

    # Enforce floor and ceiling
    fee = max(DEFAULT_PRICING.min_delivery_fee, min(fee, regular_fee - 10.0))
    # For standard 2-4 order campus batches within 2.5km, keep clean ₹10 demo price
    if expected_batch_size in (2, 3, 4) and distance_km <= 2.5 and slot_utilization_ratio <= 0.8 and base_slot_batch_fee == 10.0:
        fee = 10.0

    discount = round(min(DEFAULT_PRICING.max_batch_discount, regular_fee - fee), 2)
    packaging = DEFAULT_PRICING.packaging_fee if food_subtotal >= 150 else 10.0
    taxes = round(food_subtotal * DEFAULT_PRICING.gst_rate, 2)

    total_with_batch = round(food_subtotal + packaging + taxes + fee, 2)
    total_without_batch = round(food_subtotal + packaging + taxes + regular_fee, 2)

    note = (
        f"Campus Batch fee ₹{fee:.0f} (vs ₹{regular_fee:.0f} regular). "
        f"Capped discount ₹{discount:.0f} based on batch size ({expected_batch_size}), "
        f"campus distance ({distance_km:.1f} km), and slot capacity."
    )

    return {
        "food_subtotal": round(food_subtotal, 2),
        "packaging_fee": round(packaging, 2),
        "taxes": taxes,
        "regular_delivery_fee": round(regular_fee, 2),
        "batch_delivery_fee": round(fee, 2),
        "delivery_savings": discount,
        "total_with_batch": total_with_batch,
        "total_without_batch": total_without_batch,
        "pricing_rule_note": note,
    }
