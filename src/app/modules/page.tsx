import { ModuleHub } from "@/components/module-hub";
import { getLocalStudioUrl, isLocalWorkspace } from "@/lib/local-studio";
import { getModuleHub } from "@/lib/module-hub";

export default function ModulesPage() {
  return <ModuleHub {...getModuleHub(undefined, getLocalStudioUrl())} featureAccman={isLocalWorkspace()} />;
}
