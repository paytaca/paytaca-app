export default function () {
  return {
    sessionKeyPeerId: '<key>:<peer-id>',
    settings: {
      addressDisplayFormat: 'cashaddr' /* 'cashaddr' | 'tokenaddr' */
    },
    // Session requests (sign/transaction requests) for display on home page pending section
    sessionRequests: []
  }
}
