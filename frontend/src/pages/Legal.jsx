import { Link } from "react-router-dom";
import { CONTACT_EMAIL } from "../lib/meta.js";

const UPDATED = "30 November 2026";
const Mail = () => <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

export function Privacy() {
  return (
    <article className="legal">
      <h1>Privacy policy</h1>
      <p className="updated">Last updated {UPDATED}</p>
      <p className="lead">
        Plumbline is an independent student prototype. It collects the minimum needed to design a bathroom
        and, if you sign in, to save your projects.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>Without an account:</strong> the brief you type and the room settings you choose. They are
          used to generate a design and are not stored.</li>
        <li><strong>With an account:</strong> your email address, the name you give, your role, and a salted
          hash of your password. The password itself is never stored.</li>
        <li><strong>Saved projects:</strong> the designs you choose to save, their status, and any review note
          added to them.</li>
        <li><strong>Usage analytics:</strong> anonymous page-view counts (page, referrer, country, device type)
          through Vercel Web Analytics. It sets no cookies and does not identify you.</li>
      </ul>

      <h2>Cookies and local storage</h2>
      <p>
        Plumbline sets no cookies. Your browser's local storage keeps your sign-in token, so you stay signed in,
        and your light or dark theme choice. Both are needed for the site to work and are removed when you sign
        out or clear site data. Nothing is used for tracking or advertising, so there is no cookie banner.
      </p>

      <h2>Who processes your data</h2>
      <ul>
        <li><strong>Google Gemini API</strong> receives your design brief to interpret it and to propose and
          explain layouts. Please don't put personal information in the brief.</li>
        <li><strong>Vercel</strong> hosts the website, <strong>Render</strong> hosts the API, and
          <strong> Neon</strong> hosts the database.</li>
        <li><strong>Google Fonts</strong> serves the typefaces, so your browser contacts Google when pages load.</li>
      </ul>
      <p>We do not sell your data or share it with anyone else.</p>

      <h2>How long we keep it</h2>
      <p>Account and project data is kept until you ask us to delete it, or until this prototype shuts down.</p>

      <h2>Your choices</h2>
      <p>
        Delete individual projects from <Link to="/projects">My projects</Link>. To see, correct or delete
        everything we hold about you, including your account, email <Mail />. You'll get a reply within 30 days.
      </p>

      <h2>Security</h2>
      <p>
        All traffic is encrypted over HTTPS. Passwords are salted and hashed. Sign-in and sign-up are
        rate-limited to slow down automated attacks.
      </p>

      <h2>Changes</h2>
      <p>If this policy changes, the date at the top changes with it.</p>
    </article>
  );
}

export function Terms() {
  return (
    <article className="legal">
      <h1>Terms of use</h1>
      <p className="updated">Last updated {UPDATED}</p>
      <p className="lead">By using Plumbline you agree to these terms. If you don't, please don't use the site.</p>

      <h2>What Plumbline is</h2>
      <p>
        An independent student prototype for exploring AI-assisted bathroom design. It is not affiliated with,
        endorsed by, or run by any manufacturer. Product names, SKUs, prices and specifications are a
        representative sample compiled from public sources and may be out of date.
      </p>

      <h2>Not professional advice</h2>
      <p>
        Layouts, costs and water savings are estimates for exploration. Clearance checks follow general guidance,
        not your local building code. Water savings are modelled from published flow ratings, not measured.
        Confirm every design with a qualified professional before buying or building anything.
      </p>

      <h2>Your account</h2>
      <p>
        Keep your password private and give accurate information. You are responsible for activity on your
        account. Accounts that abuse the service may be suspended.
      </p>

      <h2>Acceptable use</h2>
      <ul>
        <li>Don't try to break, overload, or get around the security or rate limits of the service.</li>
        <li>Don't use automated tools to create accounts or send large volumes of requests.</li>
        <li>Don't submit unlawful content or other people's personal information.</li>
      </ul>

      <h2>Your content</h2>
      <p>You own the briefs and projects you create. You let us store and process them only to run the service for you.</p>

      <h2>Availability and liability</h2>
      <p>
        The service is provided as is, may change or stop at any time, and comes with no warranty. To the extent
        the law allows, we are not liable for losses from its use.
      </p>

      <h2>Contact</h2>
      <p>Questions about these terms: <Mail />. See also the <Link to="/privacy">privacy policy</Link>.</p>
    </article>
  );
}
