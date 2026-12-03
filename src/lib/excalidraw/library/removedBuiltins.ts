import selection from '../../../../public/libraries/selection.json';
/** Removed source packs stay hidden even in an older browser's library cache.
 * IDs copied to personal artwork are independent; saved scenes keep their strokes. */
const selectedCloudItems = new Set([
  ...Object.entries(selection.items).filter(([id,item])=>/^lib-(?:aws-architecture|google-cloud)-/.test(id)&&item.active).map(([id])=>id),
]);
export const removedBuiltinItem = (id: string) => id === 'lib-software-architecture-3'
  || id === 'lib-it-12' || id === 'lib-it-18' || id === 'lib-system-design-5'
  || id === 'lib-uml-deployment-5' || /^lib-k8s-network-resources-\d+$/.test(id)
  || /^lib-(?:aws|aws-serverless|aws-architecture|azure|google-cloud|kubernetes)-\d+$/.test(id) && !selectedCloudItems.has(id);
