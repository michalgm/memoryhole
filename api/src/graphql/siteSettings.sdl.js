export const schema = gql`
  type SiteSetting {
    id: String!
    description: String
    value: JSON!
    updated_at: DateTime
    updated_by: User
    updated_by_id: Int
  }

  type Query {
    siteSettings(ids: [String]): [SiteSetting]
      @requireAuth(minRole: "Restricted")
    siteSetting(id: String!): SiteSetting @requireAuth(minRole: "Restricted")
  }

  input UpsertSiteSettingInput {
    id: String!
    description: String
    value: JSON!
  }

  input UpdateSiteSettingInput {
    description: String
    value: JSON!
  }

  extend type Mutation {
    updateSiteSetting(
      id: String!
      input: UpdateSiteSettingInput!
    ): SiteSetting! @requireAuth(minRole: "Admin")
    bulkUpsertSiteSetting(input: [UpsertSiteSettingInput]!): [SiteSetting]!
      @requireAuth(minRole: "Admin")
    sendTestEmail(to: String!): Boolean! @requireAuth(minRole: "Admin")
  }
`
