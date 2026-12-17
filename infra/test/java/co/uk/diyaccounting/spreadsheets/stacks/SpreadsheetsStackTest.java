// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

package co.uk.diyaccounting.spreadsheets.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class SpreadsheetsStackTest {

    private static final List<String> PROD_DOMAIN_NAMES =
            List.of("spreadsheets.diyaccounting.co.uk", "prod-spreadsheets.diyaccounting.co.uk");
    private static final List<String> CI_DOMAIN_NAMES = List.of("ci-spreadsheets.diyaccounting.co.uk");

    private static Path writeDocRoot(Path tempDir) throws IOException {
        Path publicDir = tempDir.resolve("public");
        Files.createDirectories(publicDir);
        Files.writeString(publicDir.resolve("index.html"), "<html></html>");
        Files.createDirectories(publicDir.resolve(".well-known"));
        Files.writeString(
                publicDir.resolve(SpreadsheetsStack.PROTECTED_RESOURCE_METADATA_KEY),
                "{\"resource\":\"https://example.test\"}");
        return publicDir;
    }

    private static Template synth(String envName, Path publicDir, List<String> domainNames) {
        return synth(envName, publicDir, domainNames, "");
    }

    private static Template synth(String envName, Path publicDir, List<String> domainNames, String metricsSinkArn) {
        App app = new App();
        SpreadsheetsStack stack = new SpreadsheetsStack(
                app,
                "Test" + envName + "SpreadsheetsStack",
                SpreadsheetsStack.SpreadsheetsStackProps.builder()
                        .env(Environment.builder()
                                .account("064390746177")
                                .region("us-east-1")
                                .build())
                        .envName(envName)
                        .certificateArn("arn:aws:acm:us-east-1:064390746177:certificate/placeholder")
                        .docRootPath(publicDir.toString())
                        .domainNames(domainNames)
                        .metricsSinkArn(metricsSinkArn)
                        .build());
        return Template.fromStack(stack);
    }

    @SuppressWarnings("unchecked")
    private static String contentSecurityPolicyFrom(Template template) {
        Map<String, Map<String, Object>> policies = template.findResources("AWS::CloudFront::ResponseHeadersPolicy");
        Map<String, Object> policy = policies.values().stream()
                .filter(p -> ((String) ((Map<String, Object>) ((Map<String, Object>) p.get("Properties"))
                                                .get("ResponseHeadersPolicyConfig"))
                                        .get("Name"))
                                .endsWith("-headers")
                        && !((String) ((Map<String, Object>) ((Map<String, Object>) p.get("Properties"))
                                                .get("ResponseHeadersPolicyConfig"))
                                        .get("Name"))
                                .endsWith("-markdown-headers"))
                .findFirst()
                .orElseThrow();
        Map<String, Object> properties = (Map<String, Object>) policy.get("Properties");
        Map<String, Object> config = (Map<String, Object>) properties.get("ResponseHeadersPolicyConfig");
        Map<String, Object> securityHeadersConfig = (Map<String, Object>) config.get("SecurityHeadersConfig");
        Map<String, Object> csp = (Map<String, Object>) securityHeadersConfig.get("ContentSecurityPolicy");
        return (String) csp.get("ContentSecurityPolicy");
    }

    @Test
    void appMonitorIsNamedPerEnvironmentAndCarriesPerformanceTelemetry(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);

        Template prodTemplate = synth("prod", publicDir, PROD_DOMAIN_NAMES);
        prodTemplate.resourceCountIs("AWS::RUM::AppMonitor", 1);
        prodTemplate.hasResourceProperties(
                "AWS::RUM::AppMonitor",
                Match.objectLike(Map.of(
                        "Name",
                        "spreadsheets-web",
                        "AppMonitorConfiguration",
                        Match.objectLike(Map.of("Telemetries", Match.arrayWith(List.of("performance")))))));

        Template ciTemplate = synth("ci", publicDir, CI_DOMAIN_NAMES);
        ciTemplate.resourceCountIs("AWS::RUM::AppMonitor", 1);
        ciTemplate.hasResourceProperties(
                "AWS::RUM::AppMonitor",
                Match.objectLike(Map.of(
                        "Name",
                        "ci-spreadsheets-web",
                        "AppMonitorConfiguration",
                        Match.objectLike(Map.of("Telemetries", Match.arrayWith(List.of("performance")))))));
    }

    @Test
    void identityPoolAllowsUnauthenticatedIdentities(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.resourceCountIs("AWS::Cognito::IdentityPool", 1);
        template.hasResourceProperties(
                "AWS::Cognito::IdentityPool", Match.objectLike(Map.of("AllowUnauthenticatedIdentities", true)));
    }

    @Test
    void guestRolePolicyCarriesPutRumEvents(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        Map<String, Map<String, Object>> policies = template.findResources(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "Properties",
                        Match.objectLike(Map.of(
                                "PolicyDocument",
                                Match.objectLike(Map.of(
                                        "Statement",
                                        Match.arrayWith(
                                                List.of(Match.objectLike(Map.of("Action", "rum:PutRumEvents")))))))))));
        assertTrue(!policies.isEmpty(), "expected an IAM policy carrying rum:PutRumEvents");
    }

    @Test
    @SuppressWarnings("unchecked")
    void markdownCopiesOfArticlesAreServedWithNoindex(@TempDir Path tempDir) throws IOException {
        Template template = synth("ci", writeDocRoot(tempDir), CI_DOMAIN_NAMES);

        Map<String, Map<String, Object>> distributions = template.findResources("AWS::CloudFront::Distribution");
        Map<String, Object> config = (Map<String, Object>)
                ((Map<String, Object>) distributions.values().iterator().next().get("Properties"))
                        .get("DistributionConfig");
        List<Map<String, Object>> behaviors = (List<Map<String, Object>>) config.get("CacheBehaviors");
        assertEquals(1, behaviors.size());
        assertEquals("/articles/*.md", behaviors.get(0).get("PathPattern"));

        Map<String, Map<String, Object>> policies = template.findResources("AWS::CloudFront::ResponseHeadersPolicy");
        boolean noindexOnMarkdownPolicy = policies.values().stream().anyMatch(p -> {
            Map<String, Object> policyConfig = (Map<String, Object>)
                    ((Map<String, Object>) p.get("Properties")).get("ResponseHeadersPolicyConfig");
            Map<String, Object> custom = (Map<String, Object>) policyConfig.get("CustomHeadersConfig");
            if (custom == null) return false;
            return ((List<Map<String, Object>>) custom.get("Items"))
                    .stream().anyMatch(h -> "X-Robots-Tag".equals(h.get("Header")) && "noindex".equals(h.get("Value")));
        });
        assertTrue(noindexOnMarkdownPolicy);
        assertEquals(
                1,
                policies.values().stream()
                        .filter(p -> String.valueOf(p).contains("X-Robots-Tag"))
                        .count());
    }

    @Test
    void contentSecurityPolicyCoversTheRumDataplane(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        String contentSecurityPolicy = contentSecurityPolicyFrom(template);

        assertTrue(contentSecurityPolicy.contains("dataplane.rum.us-east-1.amazonaws.com"));
    }

    @Test
    void docRootSyncLeavesTheRumConfigToTheRumDeployment(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(
                        Map.of("Exclude", List.of("lib/rum-config.js", ".well-known/oauth-protected-resource"))));
        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of("DistributionPaths", List.of("/lib/rum-config.js"))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void protectedResourceMetadataIsPublishedAsJsonFromTheCommittedFile(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.resourceCountIs("Custom::CDKBucketDeployment", 3);
        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of(
                        "Prune",
                        false,
                        "DistributionPaths",
                        List.of("/.well-known/oauth-protected-resource"),
                        "SystemMetadata",
                        Match.objectLike(Map.of("content-type", "application/json")))));
        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of("DistributionPaths", Match.arrayWith(List.of("/.well-known/poppy.json")))));
        assertEquals(
                1,
                template.findResources("Custom::CDKBucketDeployment").values().stream()
                        .map(resource -> ((Map<String, Object>) resource.get("Properties")).get("ServiceToken"))
                        .distinct()
                        .count(),
                "the three deployments share one handler function");
    }

    @Test
    void docRootSyncInvalidatesTheLlmsFilesAndTheFeed(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of(
                        "DistributionPaths", Match.arrayWith(List.of("/llms.txt", "/llms-full.txt", "/feed.xml")))));
    }

    @Test
    void metricsLinkIsCreatedWhenSinkArnIsConfigured(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        String sinkArn = "arn:aws:oam:us-east-1:972912397388:sink/00000000-0000-0000-0000-000000000000";
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES, sinkArn);

        template.resourceCountIs("AWS::Oam::Link", 1);
        template.hasResourceProperties(
                "AWS::Oam::Link",
                Match.objectLike(Map.of(
                        "ResourceTypes",
                        List.of("AWS::CloudWatch::Metric"),
                        "LabelTemplate",
                        "$AccountName",
                        "SinkIdentifier",
                        sinkArn)));
    }

    @Test
    void metricsLinkIsSkippedWhenSinkArnIsBlank(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.resourceCountIs("AWS::Oam::Link", 0);
    }

    @Test
    void consoleCaptureReadRoleTrustsSubmitCaptureRoleWithExternalIdAndOneAction(@TempDir Path tempDir)
            throws IOException {
        Path publicDir = writeDocRoot(tempDir);

        Template prodTemplate = synth("prod", publicDir, PROD_DOMAIN_NAMES);
        prodTemplate.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(Map.of(
                        "RoleName",
                        "spreadsheets-console-capture-read",
                        "MaxSessionDuration",
                        3600,
                        "AssumeRolePolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                List.of(Match.objectLike(Map.of(
                                        "Action",
                                        "sts:AssumeRole",
                                        "Principal",
                                        Map.of("AWS", "arn:aws:iam::972912397388:root"),
                                        "Condition",
                                        Map.of(
                                                "ArnEquals",
                                                Map.of(
                                                        "aws:PrincipalArn",
                                                        "arn:aws:iam::972912397388:role/prod-env-console-capture"),
                                                "StringEquals",
                                                Map.of("sts:ExternalId", "submit-console-capture"))))))))));
        prodTemplate.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                List.of(Map.of(
                                        "Action",
                                                List.of("cloudwatch:GetMetricData", "cloudwatch:GetMetricWidgetImage"),
                                        "Effect", "Allow",
                                        "Resource", "*")))))));

        Template ciTemplate = synth("ci", publicDir, CI_DOMAIN_NAMES);
        ciTemplate.resourcePropertiesCountIs(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "spreadsheets-console-capture-read")), 0);
    }

    private static Map<String, Object> pullerTrust(String account, String roleName) {
        return Map.of(
                "Action",
                "sts:AssumeRole",
                "Effect",
                "Allow",
                "Principal",
                Map.of("AWS", "arn:aws:iam::" + account + ":root"),
                "Condition",
                Map.of("ArnEquals", Map.of("aws:PrincipalArn", "arn:aws:iam::" + account + ":role/" + roleName)));
    }

    @Test
    void downloadsLogReadRoleTrustsOnePullRolePerSubmitAccountAndQueriesOnlyTheProdAccessLogs(@TempDir Path tempDir)
            throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        String logGroupArn = "arn:aws:logs:us-east-1:064390746177:log-group:distribution-prod-spreadsheets-logs";
        List<Map<String, Object>> trust = List.of(
                pullerTrust("972912397388", "prod-env-spreadsheets-downloads-pull"),
                pullerTrust("367191799875", "ci-env-spreadsheets-downloads-pull"));
        List<Map<String, Object>> permissions = List.of(
                Map.of(
                        "Action", "logs:StartQuery",
                        "Effect", "Allow",
                        "Resource", List.of(logGroupArn, logGroupArn + ":*")),
                Map.of(
                        "Action",
                        List.of("logs:GetQueryResults", "logs:StopQuery"),
                        "Effect",
                        "Allow",
                        "Resource",
                        "*",
                        "Condition",
                        Map.of("StringEquals", Map.of("aws:RequestedRegion", "us-east-1"))));

        Template prodTemplate = synth("prod", publicDir, PROD_DOMAIN_NAMES);
        prodTemplate.hasResourceProperties(
                "AWS::IAM::Role",
                Match.objectLike(Map.of(
                        "RoleName",
                        "spreadsheets-downloads-log-read",
                        "MaxSessionDuration",
                        3600,
                        "AssumeRolePolicyDocument",
                        Match.objectLike(Map.of("Statement", trust)))));
        prodTemplate.hasResourceProperties(
                "AWS::IAM::Policy",
                Match.objectLike(Map.of("PolicyDocument", Match.objectLike(Map.of("Statement", permissions)))));

        Template ciTemplate = synth("ci", publicDir, CI_DOMAIN_NAMES);
        ciTemplate.resourcePropertiesCountIs(
                "AWS::IAM::Role", Match.objectLike(Map.of("RoleName", "spreadsheets-downloads-log-read")), 0);
    }
}
