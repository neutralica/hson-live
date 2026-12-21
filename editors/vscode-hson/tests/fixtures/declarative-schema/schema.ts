import { Hson } from "hson-live";

export const UserSchema = Hson.schema`<hson:schema:data <def:Age <number> def:User <'age' ^{Age}> root <'user' ^{User}>>>`;
