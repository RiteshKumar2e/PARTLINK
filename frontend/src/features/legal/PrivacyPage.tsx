import { Link } from 'react-router-dom';
import { LegalLayout } from './LegalLayout';
import { CONTACT_EMAIL } from '../../lib/meta';
import { ANALYTICS_DOMAIN, readConsent, resetConsent } from '../../lib/consent';

export default function PrivacyPage() {
  const consent = readConsent();
  return (
    <LegalLayout title="Privacy policy" description="What personal data PARTLINK processes, why, and the choices you have." updated="12 December 2026">
      <p>
        This policy explains what information PARTLINK processes when organizations use the platform to list spare-part inventory, request parts and
        buy from one another, why it is processed, and the choices available to you.
      </p>

      <h2>Information we process</h2>
      <h3>Account information</h3>
      <p>Your name, work email address, optional job title, your role within your organization, and a one-way hash of your password. We never store your password itself.</p>
      <h3>Organization information</h3>
      <p>
        Organization name and type, business address and map location, contact phone and email, website, an optional business registration number,
        and verification status. Organization profiles and network listings are visible to other signed-in organizations; registration numbers are
        visible only to platform administrators.
      </p>
      <h3>Business records</h3>
      <p>
        Inventory listings, spare-part requests, quotations, procurements and their status history. These records are shared with the organizations
        taking part in each transaction, and changes are recorded in an audit log.
      </p>
      <h3>Security and session data</h3>
      <p>
        When you sign in we record the session’s expiry time, your browser’s user-agent string and your IP address, to keep the session secure and to
        investigate misuse. Server logs record request methods and paths, not the contents of forms.
      </p>

      <h2>How we use information</h2>
      <ul>
        <li>To provide the service: matching requests to inventory, routing notifications and recording transactions.</li>
        <li>To send account and workflow emails, such as email verification, password resets, matched requests and quotation updates.</li>
        <li>To keep the platform secure: rate limiting, preventing abuse, verifying businesses and moderating reported listings.</li>
        <li>To produce analytics for your own organization from its own records.</li>
      </ul>
      <p>We do not sell personal information and do not use it for advertising.</p>

      <h2>Service providers</h2>
      <ul>
        <li><strong>Database hosting:</strong> application data is stored in a hosted Turso (libSQL) database.</li>
        <li><strong>Email delivery:</strong> transactional emails are sent through the operator’s configured email provider.</li>
        <li><strong>Maps:</strong> map tiles are loaded from a tile server (OpenStreetMap by default), which receives your IP address when a map is displayed.</li>
        {ANALYTICS_DOMAIN && <li><strong>Analytics:</strong> if you allow it, anonymous usage statistics are collected with Plausible Analytics.</li>}
      </ul>

      <h2 id="cookies">Cookies and local storage</h2>
      <table className="legal__table">
        <thead>
          <tr><th>Name</th><th>Purpose</th><th>Type</th><th>Duration</th></tr>
        </thead>
        <tbody>
          <tr><td className="code">pl_session</td><td>Keeps you signed in. HttpOnly, not readable by scripts.</td><td>Strictly necessary</td><td>Until sign-out or session expiry</td></tr>
          <tr><td className="code">pl_consent</td><td>Remembers your cookie choice (browser local storage).</td><td>Strictly necessary</td><td>Until you clear it</td></tr>
          {ANALYTICS_DOMAIN && <tr><td>Plausible</td><td>Anonymous, aggregated usage statistics. Loaded only if you allow analytics; sets no cookies.</td><td>Optional</td><td>—</td></tr>}
        </tbody>
      </table>
      <p>
        {consent ? <>Your current choice: <strong>{consent === 'analytics' ? 'analytics allowed' : 'essential only'}</strong>. </> : null}
        <button type="button" className="link-btn" onClick={resetConsent}>Change cookie choice</button>
      </p>

      <h2>Retention</h2>
      <p>
        Account and organization data is kept while the account is active. Transaction records and audit logs are kept so that both organizations
        retain an accurate history of what was agreed. Expired sessions and used verification links stop working and are no longer valid for access.
      </p>

      <h2>Your choices and rights</h2>
      <p>
        You can review and update your profile and organization details in <Link to="/app/settings" className="link">Settings</Link>. Depending on where
        you are, you may have the right to access, correct, export or delete your personal information, or to object to certain processing. To make a
        request, contact the operator of this PARTLINK service{CONTACT_EMAIL ? <> at <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></> : <> through your organization’s administrator</>}.
      </p>

      <h2>Security</h2>
      <p>
        Passwords are hashed, sessions are random tokens stored only in hashed form, traffic should be served over HTTPS, and access to data is checked
        on the server for every request. No system is perfectly secure; please report any concern promptly.
      </p>

      <h2>Changes to this policy</h2>
      <p>We will update this page when our practices change and revise the date at the top.</p>
    </LegalLayout>
  );
}
