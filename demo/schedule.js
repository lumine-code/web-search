const sessions = [
  { title: "Opening remarks", start: "2026-06-08T09:00:00Z" },
  { title: "Design workshop", start: "2026-06-08T10:15:00Z" },
  { title: "Lunch break", start: "2026-06-08T12:30:00Z" },
];

function groupByDay(entries, timeZone) {
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    dateStyle: "long",
  });

  return Object.groupBy(entries, (entry) => {
    return date.format(new Date(entry.start));
  });
}

function formatAgenda(entries, timeZone) {
  const days = groupByDay(entries, timeZone);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });

  return Object.entries(days).map(([day, events]) => ({
    day,
    events: events.map(({ title, start }) => ({
      title,
      start: time.format(new Date(start)),
    })),
  }));
}

console.table(formatAgenda(sessions, "Europe/London"));
