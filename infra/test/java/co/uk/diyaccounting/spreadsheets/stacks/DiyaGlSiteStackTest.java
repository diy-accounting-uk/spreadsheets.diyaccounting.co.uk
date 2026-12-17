// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

package co.uk.diyaccounting.spreadsheets.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class DiyaGlSiteStackTest {

    private static final List<String> PROD_DOMAIN_NAMES =
            List.of("diya-gl.co.uk", "www.diya-gl.co.uk", "diya-gl.com", "www.diya-gl.com");
    private static final List<String> CI_DOMAIN_NAMES = List.of("ci.diya-gl.co.uk", "ci.diya-gl.com");

    private static Path writeDocRoot(Path tempDir) throws IOException {
        Path publicDir = tempDir.resolve("public");
        Files.createDirectories(publicDir);
        Files.writeString(publicDir.resolve("index.html"), "<html></html>");
        Files.createDirectories(publicDir.resolve(".well-known"));
        Files.writeString(
                publicDir.resolve(DiyaGlSiteStack.PROTECTED_RESOURCE_METADATA_KEY),
                "{\"resource\":\"https://example.test\"}");
        Files.writeString(tempDir.resolve("redirect-function.js"), "function handler(event) { return event.request; }");
        return publicDir;
    }

    private static Template synth(String envName, Path publicDir, List<String> domainNames) {
        return Template.fromStack(stack(new App(), envName, publicDir, domainNames));
    }

    private static DiyaGlSiteStack stack(App app, String envName, Path publicDir, List<String> domainNames) {
        return new DiyaGlSiteStack(
                app,
                "Test" + envName + "DiyaGlSiteStack",
                DiyaGlSiteStack.DiyaGlSiteStackProps.builder()
                        .env(Environment.builder()
                                .account("064390746177")
                                .region("us-east-1")
                                .build())
                        .envName(envName)
                        .certificateArn("arn:aws:acm:us-east-1:064390746177:certificate/placeholder")
                        .docRootPath(publicDir.toString())
                        .domainNames(domainNames)
                        .build());
    }

    @SuppressWarnings("unchecked")
    private static String contentSecurityPolicyFrom(Template template) {
        Map<String, Map<String, Object>> policies = template.findResources("AWS::CloudFront::ResponseHeadersPolicy");
        Map<String, Object> policy = policies.values().iterator().next();
        Map<String, Object> properties = (Map<String, Object>) policy.get("Properties");
        Map<String, Object> config = (Map<String, Object>) properties.get("ResponseHeadersPolicyConfig");
        Map<String, Object> securityHeadersConfig = (Map<String, Object>) config.get("SecurityHeadersConfig");
        Map<String, Object> csp = (Map<String, Object>) securityHeadersConfig.get("ContentSecurityPolicy");
        return (String) csp.get("ContentSecurityPolicy");
    }

    @Test
    void distributionAliasesMatchDomainNamesPerEnvironment(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);

        Template prodTemplate = synth("prod", publicDir, PROD_DOMAIN_NAMES);
        prodTemplate.hasResourceProperties(
                "AWS::CloudFront::Distribution",
                Match.objectLike(Map.of("DistributionConfig", Match.objectLike(Map.of("Aliases", PROD_DOMAIN_NAMES)))));

        Template ciTemplate = synth("ci", publicDir, CI_DOMAIN_NAMES);
        ciTemplate.hasResourceProperties(
                "AWS::CloudFront::Distribution",
                Match.objectLike(Map.of("DistributionConfig", Match.objectLike(Map.of("Aliases", CI_DOMAIN_NAMES)))));
    }

    @Test
    void securityHeadersPolicyAllowsSubmitAndExcludesPaypal(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        String contentSecurityPolicy = contentSecurityPolicyFrom(template);

        assertTrue(contentSecurityPolicy.contains("https://submit.diyaccounting.co.uk"));
        assertFalse(contentSecurityPolicy.toLowerCase(java.util.Locale.ROOT).contains("paypal"));
    }

    @Test
    void ciConnectSrcAdmitsTheCiSubmitHostsAndProdDoesNot(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        List<String> ciSubmitHosts = List.of(
                "https://ci.submit.diyaccounting.co.uk",
                "https://ci-set1.submit.diyaccounting.co.uk",
                "https://ci-set2.submit.diyaccounting.co.uk");

        String ciConnectSrc = connectSrcOf(contentSecurityPolicyFrom(synth("ci", publicDir, CI_DOMAIN_NAMES)));
        for (String host : ciSubmitHosts) {
            assertTrue(ciConnectSrc.contains(host), "ci connect-src admits " + host);
        }
        assertTrue(ciConnectSrc.contains("https://submit.diyaccounting.co.uk"));

        String prodConnectSrc = connectSrcOf(contentSecurityPolicyFrom(synth("prod", publicDir, PROD_DOMAIN_NAMES)));
        for (String host : ciSubmitHosts) {
            assertFalse(prodConnectSrc.contains(host), "prod connect-src refuses " + host);
        }
        assertTrue(prodConnectSrc.contains("https://submit.diyaccounting.co.uk"));
    }

    private static String connectSrcOf(String contentSecurityPolicy) {
        int start = contentSecurityPolicy.indexOf("connect-src ");
        return contentSecurityPolicy.substring(start, contentSecurityPolicy.indexOf(';', start));
    }

    @Test
    void redirectFunctionAttachedExactlyOnce(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.resourceCountIs("AWS::CloudFront::Function", 1);
    }

    @Test
    void originBucketBlocksAllPublicAccess(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        var publicAccessBlock = Match.objectLike(Map.of(
                "BlockPublicAcls", true,
                "BlockPublicPolicy", true,
                "IgnorePublicAcls", true,
                "RestrictPublicBuckets", true));

        template.hasResourceProperties(
                "AWS::S3::Bucket", Match.objectLike(Map.of("PublicAccessBlockConfiguration", publicAccessBlock)));
    }

    @Test
    void outputsCarryEachOutputName(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        assertEquals(3, template.findOutputs("*", Match.anyValue()).size());
    }

    @Test
    void webDeploymentPrunesEverythingButTheRunnersAndTheMetadata(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of(
                        "Prune", true, "Exclude", List.of("runners/*", ".well-known/oauth-protected-resource"))));
    }

    @Test
    @SuppressWarnings("unchecked")
    void protectedResourceMetadataIsPublishedAsJsonFromTheCommittedFile(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        Template template = synth("ci", publicDir, CI_DOMAIN_NAMES);

        template.resourceCountIs("Custom::CDKBucketDeployment", 2);
        template.hasResourceProperties(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of(
                        "Prune",
                        false,
                        "DistributionPaths",
                        List.of("/.well-known/oauth-protected-resource"),
                        "SystemMetadata",
                        Match.objectLike(Map.of("content-type", "application/json")))));
        assertEquals(
                1,
                template.findResources("Custom::CDKBucketDeployment").values().stream()
                        .map(resource -> ((Map<String, Object>) resource.get("Properties")).get("ServiceToken"))
                        .distinct()
                        .count(),
                "the two deployments share one handler function");
    }

    @Test
    void probePagesStayOutOfTheDeployedDocRoot(@TempDir Path tempDir) throws IOException {
        Path publicDir = writeDocRoot(tempDir);
        for (String probe : DiyaGlSiteStack.PROBE_PAGES) {
            Files.writeString(publicDir.resolve(probe), "probe");
        }
        Path outDir = tempDir.resolve("cdk.out");
        App app = App.Builder.create().outdir(outDir.toString()).build();
        stack(app, "ci", publicDir, CI_DOMAIN_NAMES);
        app.synth();

        List<Path> docRootAssets;
        try (Stream<Path> entries = Files.list(outDir)) {
            docRootAssets = entries.filter(entry -> Files.exists(entry.resolve("index.html")))
                    .toList();
        }
        assertEquals(1, docRootAssets.size(), "one staged doc root");
        for (String probe : DiyaGlSiteStack.PROBE_PAGES) {
            assertFalse(Files.exists(docRootAssets.get(0).resolve(probe)), probe + " is not deployed");
        }
    }

    @Test
    void everyProbeFileInTheSiteDocRootIsLeftOutOfTheDeploy() throws IOException {
        Path docRoot = Path.of("web", "diya-gl.co.uk", "public");
        List<String> probeFiles;
        try (Stream<Path> files = Files.walk(docRoot)) {
            probeFiles = files.filter(Files::isRegularFile)
                    .filter(file -> file.getFileName().toString().contains("probe"))
                    .map(file -> docRoot.relativize(file).toString().replace('\\', '/'))
                    .sorted()
                    .toList();
        }
        assertEquals(DiyaGlSiteStack.PROBE_PAGES.stream().sorted().toList(), probeFiles);
    }
}
