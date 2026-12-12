import { Link } from 'react-router-dom';
import { LegalLayout } from './LegalLayout';
import { CONTACT_EMAIL } from '../../lib/meta';

export default function TermsPage() {
  return (
    <LegalLayout title="Terms of use" description="The rules for using PARTLINK to list inventory, request parts and trade with other organizations." updated="12 December 2026">
      <p>
        These terms govern the use of PARTLINK, a network on which businesses list industrial spare parts, request parts and exchange quotations. By
        creating an account or using the service you agree to them on behalf of yourself and the organization you represent.
      </p>

      <h2>1. Accounts and organizations</h2>
      <ul>
        <li>PARTLINK is for businesses. You must be authorized to act for the organization you register or join.</li>
        <li>Keep your sign-in details confidential. You are responsible for activity under your account.</li>
        <li>Organization administrators control membership and are responsible for removing people who should no longer have access.</li>
        <li>Business verification indicates that registration details were reviewed; it is not an endorsement or a guarantee of performance.</li>
      </ul>

      <h2>2. Listings and stock</h2>
      <ul>
        <li>Listings must describe real parts accurately, including part numbers, specifications and condition (new, refurbished or used).</li>
        <li>Keep quantities current and confirm stock regularly. Listings show when stock was last confirmed so buyers can judge availability.</li>
        <li>Do not list items you are not entitled to sell, counterfeit parts, or anything unlawful to trade.</li>
      </ul>

      <h2>3. Requests, quotations and procurements</h2>
      <ul>
        <li>When you submit a quotation you confirm that the quoted quantity is physically available on the stated terms.</li>
        <li>
          Accepting a quotation records a commitment between the buyer and the supplier. The resulting agreement — including price, delivery, payment,
          warranty and returns — is between those organizations. PARTLINK is not a party to it and does not process payments.
        </li>
        <li>Update procurement status honestly. Status changes are recorded in an audit trail visible to both parties.</li>
        <li>Matching results are decision support. The buyer remains responsible for confirming that a part is suitable for its application.</li>
      </ul>

      <h2>4. Acceptable use</h2>
      <p>You must not:</p>
      <ul>
        <li>misrepresent your identity, organization, stock or the condition of parts;</li>
        <li>scrape, copy or resell network data, or attempt to access data or accounts that are not yours;</li>
        <li>interfere with the service, probe it for vulnerabilities without permission, or bypass rate limits or security controls;</li>
        <li>send spam or use contact details obtained through PARTLINK for unrelated marketing.</li>
      </ul>

      <h2>5. Moderation and suspension</h2>
      <p>
        Listings can be reported by other organizations. Platform administrators may hide listings, decline verification, disable users or suspend
        organizations that breach these terms or put other users at risk. Actions are recorded in the audit log.
      </p>

      <h2>6. Your content</h2>
      <p>
        You keep ownership of the information and images you upload. You allow PARTLINK to store, process and display them to other users as needed to
        operate the service. Personal information is handled as described in the <Link to="/privacy" className="link">privacy policy</Link>.
      </p>

      <h2>7. Availability and disclaimers</h2>
      <p>
        We work to keep PARTLINK available and accurate, but the service is provided “as is”. Listings, quotations and stock levels are supplied by
        users, and we do not guarantee their accuracy, the quality of parts, or the outcome of any transaction.
      </p>

      <h2>8. Limitation of liability</h2>
      <p>
        To the extent permitted by law, PARTLINK is not liable for indirect or consequential losses, including production downtime or lost profits,
        arising from the use of the service or from transactions between organizations.
      </p>

      <h2>9. Changes and termination</h2>
      <p>
        We may update these terms; material changes will be communicated in the service. You may stop using PARTLINK at any time. We may end access for
        breaches of these terms.
      </p>

      <h2>10. Contact</h2>
      <p>
        Questions about these terms can be sent to the operator of this PARTLINK service
        {CONTACT_EMAIL ? <> at <a className="link" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</> : <> through your organization’s administrator.</>}
      </p>
    </LegalLayout>
  );
}
