import { describe, expect, it } from 'vitest';
import { parseSignature, splitName } from '../src/core/signature';

// All names, companies, numbers and addresses here are made up.
describe('signature parser', () => {
  it('reads a classic stacked signature', () => {
    const s = parseSignature(`Thanks,

Dana Whitfield
Purchasing Manager
Brightline Plastics, Inc.
4410 Example Parkway
Dayton, OH 45414
Office: 937-555-0142 x 218
Cell: (937) 555-0199
Fax: 937-555-0100
dana.whitfield@brightline-example.com
www.brightline-example.com`);
    expect(s).toMatchObject({
      name: 'Dana Whitfield', first_name: 'Dana', last_name: 'Whitfield', title: 'Purchasing Manager',
      company: 'Brightline Plastics, Inc.', street: '4410 Example Parkway', city: 'Dayton', state: 'OH', zip: '45414',
      office_phone: '937-555-0142', office_ext: '218', cell_phone: '937-555-0199', other_phone: '',
      email: 'dana.whitfield@brightline-example.com', website: 'www.brightline-example.com',
    });
    expect(s.unused).toEqual([]);
  });

  it('reads a one-line pipe signature with letter labels', () => {
    const s = parseSignature(`Marcus T. Ollander, PE | Sr. Process Engineer | Northfork Molding LLC
1200 Sample Rd, Suite 4 | Florence, KY 41042
O: 859.555.0110 | M: 859.555.0177 | E: mollander@northfork-example.net`);
    expect(s).toMatchObject({
      name: 'Marcus T. Ollander, PE', first_name: 'Marcus', last_name: 'Ollander', title: 'Sr. Process Engineer',
      company: 'Northfork Molding LLC', street: '1200 Sample Rd, Suite 4', city: 'Florence', state: 'KY', zip: '41042',
      office_phone: '859-555-0110', cell_phone: '859-555-0177', email: 'mollander@northfork-example.net',
    });
  });

  it('reads the street and city on one line, full state name, unlabeled phones', () => {
    const s = parseSignature(`Priya Raman
Quality Director
Coldwater Extrusions
77 Industrial Blvd., Fort Wayne, Indiana 46802
260-555-0123
260-555-0188
praman@coldwaterext-example.com`);
    expect(s).toMatchObject({
      name: 'Priya Raman', title: 'Quality Director', company: 'Coldwater Extrusions',
      street: '77 Industrial Blvd.', city: 'Fort Wayne', state: 'IN', zip: '46802',
      office_phone: '260-555-0123', cell_phone: '260-555-0188',
    });
  });

  it('takes the company from the email domain when there is no company line', () => {
    const s = parseSignature(`Tom Becker
Plant Manager
tbecker@river-bend-example.com
(513) 555-0101 ext. 4`);
    expect(s).toMatchObject({ name: 'Tom Becker', title: 'Plant Manager', company: 'River Bend Example', office_phone: '513-555-0101', office_ext: '4' });
  });

  it('ignores disclaimers, images and social links', () => {
    const s = parseSignature(`Lee Ann Morrow
Buyer
[cid:image001.png@01DA]
Acme Example Corp.
lmorrow@acme-example.com
https://www.linkedin.com/in/leeann-example
CONFIDENTIALITY NOTICE: This e-mail message, including any attachments, is for the sole use of the intended recipient(s) and may contain confidential information.`);
    expect(s).toMatchObject({ name: 'Lee Ann Morrow', first_name: 'Lee', last_name: 'Morrow', title: 'Buyer', company: 'Acme Example Corp.', website: '' });
    expect(s.unused).toEqual([]);
  });

  it('handles a suite line, Direct/Mobile labels, ALL-CAPS names and a bare web site', () => {
    const s = parseSignature(`Regards,
JOHN Q. SAMPLE
Director of Operations
EXAMPLE POLYMERS CORP
1500 Sample Industrial Dr.
Suite 200
Lexington, KY 40511
Direct: 859.555.0144  |  Mobile: 859.555.0145
examplepolymers.com`);
    expect(s).toMatchObject({
      name: 'John Q. Sample', title: 'Director of Operations', company: 'EXAMPLE POLYMERS CORP', website: 'examplepolymers.com',
      street: '1500 Sample Industrial Dr. Suite 200', city: 'Lexington', state: 'KY', zip: '40511', office_phone: '859-555-0144', cell_phone: '859-555-0145',
    });
  });

  it('splits "VP Sales, Example Molding Co." into title and company', () => {
    const s = parseSignature('--\nChris Doe\nVP Sales, Example Molding Co.\nP: (419) 555-0177\nE: cdoe@examplemolding.com');
    expect(s).toMatchObject({ name: 'Chris Doe', title: 'VP Sales', company: 'Example Molding Co.', office_phone: '419-555-0177', email: 'cdoe@examplemolding.com' });
  });

  it('reads "office … / cell …" on one line and T/M letter labels', () => {
    expect(parseSignature('Robert Smith\nMaintenance Supervisor\n555 Example Road, Mansfield, OH 44903\noffice 419 555 0110 / cell 419 555 0111')).toMatchObject({
      office_phone: '419-555-0110', cell_phone: '419-555-0111', street: '555 Example Road', city: 'Mansfield', zip: '44903',
    });
    expect(parseSignature('Maria Gonzalez\nAccount Manager\nT 513-555-0120 ext 115\nM 513-555-0121\nSent from my iPhone')).toMatchObject({
      office_phone: '513-555-0120', office_ext: '115', cell_phone: '513-555-0121', unused: [],
    });
  });

  it('splits names', () => {
    expect(splitName('Tobin R. Vale')).toEqual({ first: 'Tobin', last: 'Vale' });
    expect(splitName('Quill Harrow II')).toEqual({ first: 'Quill', last: 'Harrow' });
    expect(splitName('Harrow, Quill')).toEqual({ first: 'Quill', last: 'Harrow' });
    expect(splitName('Cher')).toEqual({ first: 'Cher', last: '' });
  });
});
