// google.js: the Google connection used by Export to Google Sheets (src/shared/services/export.js).

// The OAuth client ID of the "EduCentral" Google Cloud project. It is public by design: there is no secret here, and Google
// accepts it only from the web addresses listed for it. While it is empty, the portal says Google Sheets is not connected.
// If the portal gets a new address, add it in the Google Cloud console > Google Auth Platform > Clients > EduCentral
// website, under Authorized JavaScript origins.
const GOOGLE_CLIENT_ID = "1047158274485-j00omu2t05uuj9k9ldvlsj89f530ecdt.apps.googleusercontent.com";
