import {releaseRouteReport,assessReleaseRequirements} from '../src/protocol/releaseReadiness';
const routes=releaseRouteReport();
console.log(JSON.stringify({routes,missing:assessReleaseRequirements({}),summary:[1,2,3,4].map(stage=>({stage,candidates:routes.filter(r=>r.stage===stage).length,enabled:routes.filter(r=>r.stage===stage&&r.enabled).length})),authorization:false},null,2));
