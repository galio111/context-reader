import { issuer,privateHeaders } from "@/lib/chatOAuth";
export function GET(){return Response.json({issuer,authorization_endpoint:issuer+"/chat-connect/authorize",token_endpoint:issuer+"/chat-connect/token",
  registration_endpoint:issuer+"/chat-connect/register",response_types_supported:["code"],grant_types_supported:["authorization_code","refresh_token"],
  token_endpoint_auth_methods_supported:["none","client_secret_basic","client_secret_post"],code_challenge_methods_supported:["S256"],
  scopes_supported:["context.read","offline_access"],authorization_response_iss_parameter_supported:true},{headers:privateHeaders});}
