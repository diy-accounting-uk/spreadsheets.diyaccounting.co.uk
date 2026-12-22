// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

package co.uk.diyaccounting.spreadsheets.stacks;

import static co.uk.diyaccounting.spreadsheets.utils.Kind.infof;
import static co.uk.diyaccounting.spreadsheets.utils.KindCdk.cfnOutput;
import static co.uk.diyaccounting.spreadsheets.utils.KindCdk.ensureLogGroupWithDependency;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.ArnComponents;
import software.amazon.awscdk.AssetHashType;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.RemovalPolicy;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.Tags;
import software.amazon.awscdk.services.certificatemanager.Certificate;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.Distribution;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.HeadersFrameOption;
import software.amazon.awscdk.services.cloudfront.HeadersReferrerPolicy;
import software.amazon.awscdk.services.cloudfront.IOrigin;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeader;
import software.amazon.awscdk.services.cloudfront.ResponseCustomHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentSecurityPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersContentTypeOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersCorsBehavior;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersFrameOptions;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersReferrerPolicy;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersStrictTransportSecurity;
import software.amazon.awscdk.services.cloudfront.ResponseHeadersXSSProtection;
import software.amazon.awscdk.services.cloudfront.ResponseSecurityHeadersBehavior;
import software.amazon.awscdk.services.cloudfront.S3OriginAccessControl;
import software.amazon.awscdk.services.cloudfront.SSLMethod;
import software.amazon.awscdk.services.cloudfront.Signing;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOrigin;
import software.amazon.awscdk.services.cloudfront.origins.S3BucketOriginWithOACProps;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.iam.ServicePrincipal;
import software.amazon.awscdk.services.logs.CfnDelivery;
import software.amazon.awscdk.services.logs.CfnDeliveryDestination;
import software.amazon.awscdk.services.logs.CfnDeliveryDestinationProps;
import software.amazon.awscdk.services.logs.CfnDeliveryProps;
import software.amazon.awscdk.services.logs.CfnDeliverySource;
import software.amazon.awscdk.services.logs.CfnDeliverySourceProps;
import software.amazon.awscdk.services.logs.ILogGroup;
import software.amazon.awscdk.services.s3.BlockPublicAccess;
import software.amazon.awscdk.services.s3.Bucket;
import software.amazon.awscdk.services.s3.BucketEncryption;
import software.amazon.awscdk.services.s3.assets.AssetOptions;
import software.amazon.awscdk.services.s3.deployment.BucketDeployment;
import software.amazon.awscdk.services.s3.deployment.Source;
import software.constructs.Construct;

/**
 * DiyaGlSiteStack: S3 + CloudFront for the diya-gl.co.uk static site.
 * <p>
 * Modelled on SpreadsheetsStack with the same pattern:
 * - No Route53 records (those live in root account, managed by root.diyaccounting.co.uk repo)
 * - No Lambda function URL integration
 * - CSP scoped to the DIYA-GL pages: no PayPal, no GitHub avatar/API hosts
 * - Cert referenced by ARN, not created by CDK (cross-account zone problem)
 * - Optional CloudFront Function for URL redirects (generated from redirects.toml)
 */
public class DiyaGlSiteStack extends Stack {

    // Test fixtures the browser tests open from the doc root; they are not pages for visitors.
    public static final List<String> PROBE_PAGES =
            List.of("probe.html", "probe.js", "save-probe.html", "save-probe.js", "headlines-probe.html");
    // The prefix the deploy workflow syncs the offline runners into after the stack.
    public static final String RUNNERS_PREFIX = "runners/*";
    public static final String PROTECTED_RESOURCE_METADATA_KEY = ".well-known/oauth-protected-resource";

    public final Bucket originBucket;
    public final Distribution distribution;
    public final BucketDeployment webDeployment;

    @Value.Immutable
    public interface DiyaGlSiteStackProps extends StackProps {
        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return false;
        }

        String envName();

        String certificateArn();

        String docRootPath();

        /** Domain names for the CloudFront distribution (e.g. diya-gl.co.uk, www.diya-gl.co.uk) */
        List<String> domainNames();

        static ImmutableDiyaGlSiteStackProps.Builder builder() {
            return ImmutableDiyaGlSiteStackProps.builder();
        }
    }

    /**
     * Loads the security header values from the classpath resource shared with
     * web/browser-tests/serve.js, so the CloudFront response headers policy and the
     * browser test server always send the same headers.
     */
    private static JsonNode loadSecurityHeaders() {
        try (InputStream stream = DiyaGlSiteStack.class.getResourceAsStream("/diya-gl-security-headers.json")) {
            if (stream == null) {
                throw new IllegalStateException("diya-gl-security-headers.json not found on the classpath");
            }
            return new ObjectMapper().readTree(stream);
        } catch (IOException e) {
            throw new IllegalStateException("Failed to read diya-gl-security-headers.json", e);
        }
    }

    /**
     * The CSP for one environment. Outside prod, connect-src also admits the ci Submit hosts
     * (nonProdConnectSrc), so the ci site can reach the ci Submit sets' books API.
     */
    static String contentSecurityPolicyFor(String envName, JsonNode securityHeaders) {
        String csp = securityHeaders.get("contentSecurityPolicy").asText();
        if ("prod".equals(envName)) {
            return csp;
        }
        List<String> extraHosts = new ArrayList<>();
        securityHeaders.get("nonProdConnectSrc").forEach(host -> extraHosts.add(host.asText()));
        int directiveStart = csp.indexOf("connect-src ");
        int directiveEnd = csp.indexOf(';', directiveStart);
        if (directiveStart < 0 || directiveEnd < 0) {
            throw new IllegalStateException("diya-gl-security-headers.json has no connect-src directive");
        }
        return csp.substring(0, directiveEnd) + " " + String.join(" ", extraHosts) + csp.substring(directiveEnd);
    }

    public DiyaGlSiteStack(final Construct scope, final String id, final DiyaGlSiteStackProps props) {
        super(scope, id, StackProps.builder().env(props.getEnv()).build());

        String resourcePrefix = props.envName() + "-diya-gl";

        // Apply cost allocation tags
        Tags.of(this).add("Environment", props.envName());
        Tags.of(this).add("Application", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk/spreadsheets");
        Tags.of(this).add("CostCenter", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Owner", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Project", "@diy-accounting-uk/spreadsheets.diyaccounting.co.uk");
        Tags.of(this).add("Stack", "DiyaGlSiteStack");
        Tags.of(this).add("ManagedBy", "aws-cdk");
        Tags.of(this).add("BillingPurpose", "diya-gl-static-site");
        Tags.of(this).add("ResourceType", "static-site");
        Tags.of(this).add("Criticality", "low");
        Tags.of(this).add("DataClassification", "public");
        Tags.of(this).add("BackupRequired", "false");
        Tags.of(this).add("MonitoringEnabled", "true");

        // TLS certificate from existing ACM (must be in us-east-1 for CloudFront)
        var cert = Certificate.fromCertificateArn(this, resourcePrefix + "-WebCert", props.certificateArn());

        // S3 origin bucket — no explicit bucketName so each account gets a unique name
        // (S3 bucket names are globally unique; hardcoding causes collisions during account migration)
        this.originBucket = Bucket.Builder.create(this, resourcePrefix + "-OriginBucket")
                .versioned(false)
                .blockPublicAccess(BlockPublicAccess.BLOCK_ALL)
                .encryption(BucketEncryption.S3_MANAGED)
                .removalPolicy(RemovalPolicy.DESTROY)
                .autoDeleteObjects(true)
                .build();
        infof("Created origin bucket %s", this.originBucket.getBucketName());

        this.originBucket.addToResourcePolicy(PolicyStatement.Builder.create()
                .sid("AllowCloudFrontReadViaOAC")
                .principals(List.of(new ServicePrincipal("cloudfront.amazonaws.com")))
                .actions(List.of("s3:GetObject"))
                .resources(List.of(this.originBucket.getBucketArn() + "/*"))
                .conditions(Map.of(
                        "StringEquals",
                        Map.of("AWS:SourceAccount", this.getAccount()),
                        "ArnLike",
                        Map.of("AWS:SourceArn", "arn:aws:cloudfront::" + this.getAccount() + ":distribution/*")))
                .build());

        S3OriginAccessControl oac = S3OriginAccessControl.Builder.create(this, resourcePrefix + "-OAC")
                .signing(Signing.SIGV4_ALWAYS)
                .build();
        IOrigin origin = S3BucketOrigin.withOriginAccessControl(
                this.originBucket,
                S3BucketOriginWithOACProps.builder().originAccessControl(oac).build());

        // Security headers: values loaded from diya-gl-security-headers.json so the same
        // header set can be replayed by the browser test server in
        // web/browser-tests/serve.js. The CSP allows self and the GA hosts, plus Submit for
        // the Companies House lookup, and nothing else.
        JsonNode securityHeaders = loadSecurityHeaders();
        List<ResponseCustomHeader> customHeaders = new ArrayList<>();
        for (Map.Entry<String, JsonNode> field :
                securityHeaders.get("customHeaders").properties()) {
            customHeaders.add(ResponseCustomHeader.builder()
                    .header(field.getKey())
                    .value(field.getValue().asText())
                    .override(true)
                    .build());
        }

        ResponseHeadersPolicy responseHeadersPolicy = ResponseHeadersPolicy.Builder.create(
                        this, resourcePrefix + "-HeadersPolicy")
                .responseHeadersPolicyName(resourcePrefix + "-headers")
                .comment("Security headers for diya-gl static site")
                .corsBehavior(ResponseHeadersCorsBehavior.builder()
                        .accessControlAllowCredentials(false)
                        .accessControlAllowHeaders(List.of("*"))
                        .accessControlAllowMethods(List.of("GET", "HEAD", "OPTIONS"))
                        .accessControlAllowOrigins(List.of("*"))
                        .accessControlExposeHeaders(List.of())
                        .accessControlMaxAge(Duration.seconds(600))
                        .originOverride(true)
                        .build())
                .securityHeadersBehavior(ResponseSecurityHeadersBehavior.builder()
                        .contentSecurityPolicy(ResponseHeadersContentSecurityPolicy.builder()
                                .contentSecurityPolicy(contentSecurityPolicyFor(props.envName(), securityHeaders))
                                .override(true)
                                .build())
                        .strictTransportSecurity(ResponseHeadersStrictTransportSecurity.builder()
                                .accessControlMaxAge(Duration.seconds(securityHeaders
                                        .get("strictTransportSecurityMaxAgeSeconds")
                                        .asLong()))
                                .includeSubdomains(securityHeaders
                                        .get("strictTransportSecurityIncludeSubdomains")
                                        .asBoolean())
                                .override(true)
                                .build())
                        .contentTypeOptions(ResponseHeadersContentTypeOptions.builder()
                                .override(true)
                                .build())
                        .frameOptions(ResponseHeadersFrameOptions.builder()
                                .frameOption(HeadersFrameOption.valueOf(
                                        securityHeaders.get("frameOption").asText()))
                                .override(true)
                                .build())
                        .referrerPolicy(ResponseHeadersReferrerPolicy.builder()
                                .referrerPolicy(HeadersReferrerPolicy.valueOf(securityHeaders
                                        .get("referrerPolicy")
                                        .asText()
                                        .toUpperCase(java.util.Locale.ROOT)
                                        .replace('-', '_')))
                                .override(true)
                                .build())
                        .xssProtection(ResponseHeadersXSSProtection.builder()
                                .protection(securityHeaders.get("xssProtection").asBoolean())
                                .modeBlock(securityHeaders
                                        .get("xssProtectionModeBlock")
                                        .asBoolean())
                                .override(true)
                                .build())
                        .build())
                .customHeadersBehavior(ResponseCustomHeadersBehavior.builder()
                        .customHeaders(customHeaders)
                        .build())
                .build();

        // CloudFront Function for URL redirects (diya-gl.com and www.diya-gl.co.uk → apex)
        // Generated by scripts/build-spreadsheets-redirects.cjs from redirects.toml
        var publicDir = Paths.get(props.docRootPath()).toAbsolutePath().normalize();
        var redirectFunctionPath = publicDir.getParent().resolve("redirect-function.js");
        List<FunctionAssociation> functionAssociations = new ArrayList<>();
        if (Files.exists(redirectFunctionPath)) {
            try {
                var code = Files.readString(redirectFunctionPath);
                var redirectFunction = Function.Builder.create(this, resourcePrefix + "-RedirectFunction")
                        .functionName(resourcePrefix + "-redirects")
                        .code(FunctionCode.fromInline(code))
                        .runtime(FunctionRuntime.JS_2_0)
                        .comment("301 redirects for diya-gl.com and www.diya-gl.co.uk")
                        .build();
                functionAssociations.add(FunctionAssociation.builder()
                        .function(redirectFunction)
                        .eventType(FunctionEventType.VIEWER_REQUEST)
                        .build());
                infof("Attached redirect CloudFront Function from %s", redirectFunctionPath);
            } catch (Exception e) {
                infof("Warning: could not read redirect function: %s", e.getMessage());
            }
        } else {
            infof("No redirect function found at %s, skipping", redirectFunctionPath);
        }

        BehaviorOptions defaultBehavior = BehaviorOptions.builder()
                .origin(origin)
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(responseHeadersPolicy)
                .functionAssociations(functionAssociations)
                .compress(true)
                .build();

        // CloudWatch log group for access logs
        String logGroupName = "distribution-" + resourcePrefix + "-logs";
        ILogGroup accessLogGroup = ensureLogGroupWithDependency(this, resourcePrefix + "-AccessLogGroup", logGroupName)
                .logGroup();

        // CloudFront distribution
        this.distribution = Distribution.Builder.create(this, resourcePrefix + "-Distribution")
                .defaultBehavior(defaultBehavior)
                .domainNames(props.domainNames())
                .certificate(cert)
                .defaultRootObject("index.html")
                .enableLogging(false) // legacy S3 logging off
                .enableIpv6(true)
                .sslSupportMethod(SSLMethod.SNI)
                .build();

        // CloudFront access logging to CloudWatch Logs
        String distributionArn = Stack.of(this)
                .formatArn(ArnComponents.builder()
                        .service("cloudfront")
                        .region("")
                        .resource("distribution")
                        .resourceName(this.distribution.getDistributionId())
                        .build());

        String deliverySourceName = resourcePrefix + "-dist-logs-src";
        String deliveryDestName = resourcePrefix + "-logs-dest";

        CfnDeliveryDestination logsDestination = new CfnDeliveryDestination(
                this,
                resourcePrefix + "-LogsDestination",
                CfnDeliveryDestinationProps.builder()
                        .name(deliveryDestName)
                        .destinationResourceArn(accessLogGroup.getLogGroupArn())
                        .outputFormat("json")
                        .build());

        CfnDeliverySource logsSource = new CfnDeliverySource(
                this,
                resourcePrefix + "-LogsSource",
                CfnDeliverySourceProps.builder()
                        .name(deliverySourceName)
                        .logType("ACCESS_LOGS")
                        .resourceArn(distributionArn)
                        .build());

        CfnDelivery logsDelivery = new CfnDelivery(
                this,
                resourcePrefix + "-LogsDelivery",
                CfnDeliveryProps.builder()
                        .deliverySourceName(deliverySourceName)
                        .deliveryDestinationArn(logsDestination.getAttrArn())
                        .build());
        logsDelivery.addResourceDependency(logsSource);

        // Deploy static site files to S3 and invalidate distribution. The probe pages stay in
        // the doc root for the browser tests that serve it, and are left out of the site. The
        // prune removes any file the doc root no longer holds; the offline runners sync into
        // /runners/ after the stack, so the prune leaves that prefix alone.
        infof("Using diya-gl doc root: %s".formatted(publicDir));
        var webDocRootSource = Source.asset(
                publicDir.toString(),
                AssetOptions.builder()
                        .assetHashType(AssetHashType.SOURCE)
                        .exclude(PROBE_PAGES)
                        .build());
        this.webDeployment = BucketDeployment.Builder.create(this, resourcePrefix + "-DeployWebContent")
                .sources(List.of(webDocRootSource))
                .destinationBucket(this.originBucket)
                .distribution(distribution)
                .distributionPaths(List.of("/*"))
                .retainOnDelete(true)
                .prune(true)
                .exclude(List.of(RUNNERS_PREFIX, PROTECTED_RESOURCE_METADATA_KEY))
                .build();

        // The protected resource metadata file has no extension, so the sync in the main
        // deployment would give it a binary content type, and its prune would remove it. It is
        // read from the committed file and published here as JSON.
        String protectedResourceMetadata =
                readProtectedResourceMetadata(publicDir.resolve(PROTECTED_RESOURCE_METADATA_KEY));
        BucketDeployment protectedResourceMetadataDeployment = BucketDeployment.Builder.create(
                        this, resourcePrefix + "-DeployProtectedResourceMetadata")
                .sources(List.of(Source.data(PROTECTED_RESOURCE_METADATA_KEY, protectedResourceMetadata)))
                .contentType("application/json")
                .destinationBucket(this.originBucket)
                .distribution(distribution)
                .distributionPaths(List.of("/" + PROTECTED_RESOURCE_METADATA_KEY))
                .retainOnDelete(true)
                .prune(false)
                .build();
        protectedResourceMetadataDeployment.getNode().addDependency(this.webDeployment);

        // Outputs
        cfnOutput(this, "DistributionDomainName", this.distribution.getDomainName());
        cfnOutput(this, "DistributionId", this.distribution.getDistributionId());
        cfnOutput(this, "OriginBucketName", this.originBucket.getBucketName());

        infof("DiyaGlSiteStack %s created for %s", this.getNode().getId(), String.join(", ", props.domainNames()));
    }

    private static String readProtectedResourceMetadata(java.nio.file.Path file) {
        try {
            return Files.readString(file);
        } catch (IOException e) {
            throw new java.io.UncheckedIOException("Cannot read " + file, e);
        }
    }
}
