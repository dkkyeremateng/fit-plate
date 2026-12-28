// Package api holds the API's contract, so the server can hand it out and the tests can check every answer against it.
package api

import _ "embed"

// Contract is the OpenAPI document.
//
//go:embed openapi.yaml
var Contract []byte
