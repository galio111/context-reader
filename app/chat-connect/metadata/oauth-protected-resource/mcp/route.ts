import { issuer,resource,privateHeaders } from "@/lib/chatOAuth";
export function GET(){return Response.json({resource,resource_name:"Context Reader",authorization_servers:[issuer],bearer_methods_supported:["header"], scopes_supported:["context.read","offline_access"]},{headers:privateHeaders});}
