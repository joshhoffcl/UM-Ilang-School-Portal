// google.js: the Google connection used by Export to Google Sheets (src/shared/services/export.js).

// The OAuth client ID of the school's Google Cloud project. It is public by design: there is no secret here, and Google
// accepts it only from the web addresses listed for it. While it is empty, the portal says Google Sheets is not connected.
// Setting it up: Google Cloud console > enable the Google Sheets API > Credentials > OAuth client ID (Web application),
// with the portal's address under Authorized JavaScript origins.
const GOOGLE_CLIENT_ID = "";
