import type { MembershipBenefit, ParkingRateInput } from "./api";

const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

export function formatRupiah(amount: number) {
  return rupiah.format(amount);
}

export function formatMembershipBenefit(benefit: MembershipBenefit) {
  return benefit.benefit_type === "free"
    ? "Free parking"
    : `${benefit.benefit_type === "fixed" ? formatRupiah(benefit.benefit_value!) : `${benefit.benefit_value}%`} off per visit`;
}

export function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

export function formatJakartaTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export function rateLabel(rate: ParkingRateInput) {
  const price = formatRupiah(rate.amount_rupiah);
  if (rate.pricing_type === "flat") return `${price} per visit`;
  const block =
    rate.duration_value === 1
      ? rate.duration_unit === "hours"
        ? "hour"
        : "minute"
      : `${rate.duration_value} ${rate.duration_unit}`;
  return `${price} per ${block}`;
}
