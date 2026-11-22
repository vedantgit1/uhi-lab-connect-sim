import PageHeader from "@/components/ui/PageHeader";

export const metadata = { title: "Why it is built this way" };

export default function Page() {
  return (
    <article>
      <PageHeader eyebrow="About" title="Why it is built this way" />
      <div className="prose-measure space-y-5 text-base text-ink sm:text-lg">
      <p>
        The point of UHI is that the app a patient uses does not have to own the labs it shows. So the prototype keeps the two sides apart. One
        seeker app sends a single search to a gateway, the gateway passes it on, and every later step goes straight to the lab the patient picked. That
        follows how NHA&apos;s published spec tags its calls. It also shows where government actually sits in the flow: in the gateway and the
        registry, not inside every app.
      </p>
      <p>
        Most of the screens are about what goes wrong. A lab marketplace loses trust through unlicensed labs, bait prices and reports going where the
        patient never sent them. Each of those gets one rule at the network level: a registry check at search time (re-checked by the seeker app before it confirms), a quote that expires, and a
        consent check with an audit log. No single app has to remember to do it. The small-lab console is there because the cost of integrating is
        what keeps a two-person lab off a platform, and a browser page removes that cost.
      </p>
      <p>
        The rural district, the assisted booking, the basic-phone menu, the Hindi and Marathi labels and the large-text switch are there because a
        network that only works for smartphone owners in cities is not a public network. The service record score is labelled as our proposal and shows its
        limits next to the formula. People treat a number on a screen as settled fact, and this one is a guess that needs real district data before
        anyone relies on it.
      </p>
      <h2 className="h2 pt-2">What we chose not to automate, and why</h2>
      <p>
        Nothing in this prototype calls an AI model. The explanations beside each message come from fixed templates, so the price you read is the price
        in the message. We do not interpret test results. A report shows the lab&apos;s values and reference ranges, and what they mean is a conversation
        with a doctor. Labs are ordered by a formula printed on the dashboard, so a district officer can check any ranking by hand. Consent is given only
        by the patient, or by a named frontline worker on their behalf. Registry and quote checks are yes or no rules. Where a mistake would hurt a
        patient or leave nobody answerable, we kept a person or a written rule in charge.
      </p>
      </div>
    </article>
  );
}
