const tbilisiTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tbilisi",
  dateStyle: "long",
  timeStyle: "short",
});

export function formatOrderTime(date: Date): string {
  return `${tbilisiTime.format(date)} (Tbilisi time)`;
}
