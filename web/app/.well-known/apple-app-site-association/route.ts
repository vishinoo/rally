// Universal links: https://<site>/i/<code> and /u/<username> open the app when installed.
export const dynamic = 'force-static';

export function GET() {
  const team = process.env.APPLE_TEAM_ID;
  const appIDs = team ? [`${team}.app.rally.ios`] : [];
  return Response.json({
    applinks: { details: [{ appIDs, components: [{ '/': '/i/*' }, { '/': '/u/*' }] }] },
  });
}
