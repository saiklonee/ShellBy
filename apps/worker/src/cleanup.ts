import { docker, WORKER_LABEL } from "./container.ts";

/** Deletes containers that an earlier process with the same worker ID left when it died. */
export async function deleteLeftovers(workerId: string): Promise<number> {
  const left = await docker.listContainers({ all: true, filters: { label: [`${WORKER_LABEL}=${workerId}`] } });
  await Promise.all(left.map(({ Id }) => docker.getContainer(Id).remove({ force: true, v: true })));
  return left.length;
}
