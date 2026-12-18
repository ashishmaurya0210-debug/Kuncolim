const steps = [
  {
    title: "Order before the cutoff",
    body: "Add groceries, food or stationery from Cuncolim shops. Each shop has delivery runs with a clear order-by time.",
  },
  {
    title: "Everyone's orders add up",
    body: "Your order joins other students' orders. When the run reaches the shop's minimum, it's confirmed — even a ₹10 order counts.",
  },
  {
    title: "Collect at your drop point",
    body: "The shop delivers the whole run to campus. Show your OTP, pay by cash or UPI, and take your order.",
  },
];

export default function HomePage() {
  return (
    <div className="space-y-10">
      <section className="space-y-3 pt-4">
        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">
          Everything you need, right at your campus.
        </h1>
        <p className="text-lg text-muted">
          Kuncolim brings Cuncolim market to NIT Goa — one delivery run at a time.
        </p>
      </section>

      <section aria-labelledby="how-it-works" className="space-y-4">
        <h2 id="how-it-works" className="text-xl font-semibold">
          How it works
        </h2>
        <ol className="space-y-3">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="flex gap-4 rounded-xl border border-line bg-surface p-4"
            >
              <span
                aria-hidden="true"
                className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft font-semibold text-brand-strong"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{step.title}</h3>
                <p className="mt-1 text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <p className="rounded-xl bg-brand-soft p-4 text-brand-strong">
        Sign-up opens soon for NIT Goa students.
      </p>
    </div>
  );
}
