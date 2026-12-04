import { createAccountRepository } from "@/lib/data/account-repository";
import { RemoteRepository } from "@/lib/data/repository";

export const remoteRepository = createAccountRepository(new RemoteRepository());
