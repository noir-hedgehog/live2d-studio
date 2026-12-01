// Retain the registered invitation-hand entry point used by model tooling.
const {buildPalm,offer}=require('./build-palms.cjs');
module.exports={...offer,buildOfferHand:root=>buildPalm('nearOffer',root)};
if(require.main===module)module.exports.buildOfferHand().catch(error=>{console.error(error);process.exitCode=1});
